import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { userIdOf } from "../auth";
import { MAX_UPLOAD_BYTES, STORAGE_BUCKET } from "../config";
import { asyncHandler, HttpError } from "../http";
import { supabase } from "../supabase";

/**
 * «Mi nube»: archivos cualquiera (un Word, un PDF, fotos…) para pasarlos entre el iPad, el móvil y el ordenador.
 * Van al mismo almacenamiento privado que los apuntes, en una carpeta de cada usuaria: nube/<usuaria>/<id>.
 * El nombre original (con tildes) va dentro del id, en base64url, para no depender de qué caracteres admite el
 * almacenamiento.
 */
export const filesRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });
const folder = (userId: string) => `nube/${userId}`;
const ID_RE = /^\d{13}-[a-f0-9]{8}-[A-Za-z0-9_-]{1,400}$/;

const encodeName = (name: string) => Buffer.from(name, "utf8").toString("base64url");
const decodeName = (id: string) => Buffer.from(id.split("-").slice(2).join("-"), "base64url").toString("utf8");
const pathOf = (userId: string, id: string) => {
  if (!ID_RE.test(id)) throw new HttpError(404, "fileNotFound");
  return `${folder(userId)}/${id}`;
};

filesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .list(folder(userIdOf(req)), { limit: 500, sortBy: { column: "created_at", order: "desc" } });
    if (error) throw error;
    res.json(
      (data ?? [])
        .filter((f) => ID_RE.test(f.name))
        .map((f) => ({
          id: f.name,
          name: decodeName(f.name),
          size: (f.metadata as { size?: number } | null)?.size ?? 0,
          created_at: f.created_at,
        })),
    );
  }),
);

filesRouter.post(
  "/",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(400, "noFile");
    // multer lee el nombre en latin1; lo convertimos para mantener las tildes.
    const name = Buffer.from(file.originalname, "latin1").toString("utf8").slice(0, 200) || "archivo";
    const id = `${Date.now()}-${randomUUID().slice(0, 8)}-${encodeName(name)}`;
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(`${folder(userIdOf(req))}/${id}`, file.buffer, {
        contentType: file.mimetype || "application/octet-stream",
        upsert: false,
      });
    if (error) throw error;
    res.status(201).json({ id, name, size: file.size, created_at: new Date().toISOString() });
  }),
);

filesRouter.get(
  "/:id/download",
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    // Enlace de un solo uso práctico (5 minutos), que descarga con su nombre original.
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(pathOf(userIdOf(req), id), 300, { download: decodeName(id) });
    if (error || !data) throw new HttpError(404, "fileNotFound");
    res.json({ url: data.signedUrl });
  }),
);

filesRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([pathOf(userIdOf(req), String(req.params.id))]);
    if (error) throw error;
    res.status(204).end();
  }),
);
