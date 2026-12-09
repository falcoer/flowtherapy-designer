"""
Convertit MobileSAM (Apache 2.0, https://github.com/ChaoningZhang/MobileSAM) en deux fichiers ONNX
attendus par apps/server/src/segment.ts :

  encoder.onnx  entrée  image       [1, 3, 1024, 1024] float32 (normalisée ImageNet, image en haut à gauche)
                sortie  embeddings  [1, 256, 64, 64]
  decoder.onnx  entrées embeddings  [1, 256, 64, 64]
                        coords      [B, 1, 2] float32 (pixels du repère 1024)
                        labels      [B, 1]    float32 (1 = point sur l'objet)
                sorties masks       [B, 3, 256, 256] logits basse définition
                        iou         [B, 3]

B (le nombre de points d'un lot) est libre.

Usage (dans un venv avec torch CPU, timm, onnx, onnxruntime et le paquet mobile_sam) :
  python export-mobile-sam.py mobile_sam.pt <dossier de sortie>
"""
import sys
import os

import torch
from torch import nn
from mobile_sam import sam_model_registry


class Encoder(nn.Module):
    def __init__(self, sam):
        super().__init__()
        self.enc = sam.image_encoder

    def forward(self, image):
        return self.enc(image)


class Decoder(nn.Module):
    """Un point par invite, B invites par lot, trois masques par invite (multimask)."""

    def __init__(self, sam):
        super().__init__()
        self.pe = sam.prompt_encoder
        self.md = sam.mask_decoder
        self.size = float(sam.image_encoder.img_size)

    def embed_points(self, coords, labels):
        # point de rembourrage (étiquette -1), comme le prompt encoder quand il n'y a pas de boîte
        coords = torch.cat([coords, torch.zeros_like(coords[:, :1])], dim=1)
        labels = torch.cat([labels, -torch.ones_like(labels[:, :1])], dim=1)
        coords = (coords + 0.5) / self.size
        emb = self.pe.pe_layer._pe_encoding(coords)
        lab = labels.unsqueeze(-1).expand_as(emb)
        emb = emb * (lab != -1)
        emb = emb + self.pe.not_a_point_embed.weight * (lab == -1)
        for i in range(self.pe.num_point_embeddings):
            emb = emb + self.pe.point_embeddings[i].weight * (lab == i)
        return emb

    def forward(self, embeddings, coords, labels):
        md = self.md
        sparse = self.embed_points(coords, labels)
        b = sparse.shape[0]
        out_tokens = torch.cat([md.iou_token.weight, md.mask_tokens.weight], dim=0)
        out_tokens = out_tokens.unsqueeze(0).expand(b, -1, -1)
        tokens = torch.cat([out_tokens, sparse], dim=1)
        dense = self.pe.no_mask_embed.weight.reshape(1, -1, 1, 1)
        src = embeddings.expand(b, -1, -1, -1) + dense
        pos = self.pe.get_dense_pe().expand(b, -1, -1, -1)
        _, c, h, w = src.shape
        hs, src = md.transformer(src, pos, tokens)
        iou_out = hs[:, 0, :]
        mask_out = hs[:, 1 : 1 + md.num_mask_tokens, :]
        src = src.transpose(1, 2).reshape(b, c, h, w)
        up = md.output_upscaling(src)
        hyper = torch.stack([md.output_hypernetworks_mlps[i](mask_out[:, i, :]) for i in range(md.num_mask_tokens)], dim=1)
        _, c2, h2, w2 = up.shape
        masks = (hyper @ up.reshape(b, c2, h2 * w2)).reshape(b, -1, h2, w2)
        iou = md.iou_prediction_head(iou_out)
        # le jeton 0 est le masque unique ; les trois suivants sont les candidats
        return masks[:, 1:], iou[:, 1:]


def main():
    ckpt, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    torch.set_num_threads(max(1, min(2, os.cpu_count() or 1)))
    sam = sam_model_registry["vit_t"](checkpoint=ckpt).eval()
    enc, dec = Encoder(sam).eval(), Decoder(sam).eval()
    img = torch.randn(1, 3, 1024, 1024)
    with torch.no_grad():
        emb = enc(img)
        coords = torch.tensor([[[300.0, 400.0]], [[700.0, 200.0]]])
        labels = torch.ones(2, 1)
        ref_m, ref_i = dec(emb, coords, labels)
        # contrôle : même résultat que le chemin d'origine du modèle pour le premier point
        sp, de = sam.prompt_encoder(points=(coords[:1], labels[:1]), boxes=None, masks=None)
        m0, i0 = sam.mask_decoder(image_embeddings=emb, image_pe=sam.prompt_encoder.get_dense_pe(), sparse_prompt_embeddings=sp, dense_prompt_embeddings=de, multimask_output=True)
        print("écart avec le modèle d'origine :", float((m0 - ref_m[:1]).abs().max()), float((i0 - ref_i[:1]).abs().max()))

    del ref_m, ref_i, sp, de, m0, i0
    with torch.no_grad():
        torch.onnx.export(enc, img, os.path.join(out, "encoder.onnx"), input_names=["image"], output_names=["embeddings"], opset_version=17, do_constant_folding=True, dynamo=False)
        torch.onnx.export(
            dec,
            (emb, coords, labels),
            os.path.join(out, "decoder.onnx"),
            input_names=["embeddings", "coords", "labels"],
            output_names=["masks", "iou"],
            dynamic_axes={"coords": {0: "B"}, "labels": {0: "B"}, "masks": {0: "B"}, "iou": {0: "B"}},
            opset_version=17,
            do_constant_folding=True,
            dynamo=False,
        )

    import numpy as np
    import onnxruntime as ort

    e = ort.InferenceSession(os.path.join(out, "encoder.onnx"), providers=["CPUExecutionProvider"])
    d = ort.InferenceSession(os.path.join(out, "decoder.onnx"), providers=["CPUExecutionProvider"])
    oe = e.run(None, {"image": img.numpy()})[0]
    print("encodeur ONNX contre torch :", float(np.abs(oe - emb.numpy()).max()))
    c5 = np.random.rand(5, 1, 2).astype(np.float32) * 1000
    om, oi = d.run(None, {"embeddings": oe, "coords": c5, "labels": np.ones((5, 1), np.float32)})
    with torch.no_grad():
        tm, ti = dec(torch.from_numpy(oe), torch.from_numpy(c5), torch.ones(5, 1))
    print("décodeur ONNX contre torch (lot de 5) :", om.shape, oi.shape, float(np.abs(om - tm.numpy()).max()), float(np.abs(oi - ti.numpy()).max()))
    for f in ("encoder.onnx", "decoder.onnx"):
        print(f, round(os.path.getsize(os.path.join(out, f)) / 1e6, 1), "Mo")


if __name__ == "__main__":
    main()
