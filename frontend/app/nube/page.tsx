"use client";

import { ArrowLeft, CloudArrowUp, DownloadSimple, File as FileIcon, Trash } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { api, errorMessage, uploadFile } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { sharePdf, shouldMakePdf } from "@/lib/pdfExport";

/**
 * «Mi nube»: sube un archivo cualquiera desde el iPad o el móvil (un Word, un PDF, fotos…) y descárgalo en el
 * ordenador, o al revés. Los archivos son privados: solo los ve ella.
 */

interface CloudFile {
  id: string;
  name: string;
  size: number;
  created_at: string;
}

const TEXT = {
  es: {
    title: "Mi nube",
    subtitle: "Sube archivos desde el iPad o el móvil y descárgalos en el ordenador (o al revés). Solo los ves tú.",
    back: "Biblioteca",
    choose: "Subir archivos",
    hint: "Word, PDF, PowerPoint, fotos… hasta 50 MB cada uno.",
    uploading: (n: number, total: number, pct: number) => `Subiendo ${n} de ${total}… ${pct} %`,
    empty: "Aún no hay nada. Sube un archivo y lo tendrás en todos tus dispositivos.",
    download: "Descargar",
    ready: "Listo: toca para guardarlo",
    remove: "Borrar",
    confirmRemove: (name: string) => `¿Borrar «${name}» de tu nube?`,
    used: (mb: string) => `${mb} MB usados`,
  },
  pt: {
    title: "A minha nuvem",
    subtitle:
      "Carrega ficheiros a partir do iPad ou do telemóvel e descarrega-os no computador (ou ao contrário). Só tu os vês.",
    back: "Biblioteca",
    choose: "Carregar ficheiros",
    hint: "Word, PDF, PowerPoint, fotos… até 50 MB cada um.",
    uploading: (n: number, total: number, pct: number) => `A carregar ${n} de ${total}… ${pct} %`,
    empty: "Ainda não há nada. Carrega um ficheiro e tê-lo-ás em todos os teus dispositivos.",
    download: "Descarregar",
    ready: "Pronto: toca para guardar",
    remove: "Apagar",
    confirmRemove: (name: string) => `Apagar «${name}» da tua nuvem?`,
    used: (mb: string) => `${mb} MB usados`,
  },
};

const sizeText = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Guarda el archivo: en el iPad/móvil con el menú de compartir (Guardar en Archivos); en el ordenador, descarga. */
async function save(file: File) {
  if (shouldMakePdf()) return sharePdf(file);
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "done" as const;
}

export default function CloudPage() {
  const lang = useLang();
  const tx = TEXT[lang];
  const [files, setFiles] = useState<CloudFile[] | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [busyId, setBusyId] = useState("");
  // Archivo ya bajado que espera a que toque otra vez (en el iPad, Apple lo exige para abrir el menú de compartir).
  const [ready, setReady] = useState<{ id: string; file: File } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api
      .get<CloudFile[]>("/files")
      .then(setFiles)
      .catch((err) => setError(errorMessage(err)));
  }, []);
  useEffect(load, [load]);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setError("");
    const all = [...list];
    try {
      for (const [i, f] of all.entries()) {
        setProgress(tx.uploading(i + 1, all.length, 0));
        const added = await uploadFile<CloudFile>(
          f,
          {},
          (p) => setProgress(tx.uploading(i + 1, all.length, Math.round(p * 100))),
          "/files",
        );
        setFiles((prev) => [added, ...(prev ?? [])]);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setProgress("");
      if (input.current) input.current.value = "";
    }
  }

  async function download(f: CloudFile) {
    setBusyId(f.id);
    setError("");
    setReady(null);
    try {
      const { url } = await api.get<{ url: string }>(`/files/${f.id}/download`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = new File([await res.blob()], f.name, { type: res.headers.get("content-type") ?? "" });
      if ((await save(file)) === "needs-tap") setReady({ id: f.id, file });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  async function remove(f: CloudFile) {
    if (!window.confirm(tx.confirmRemove(f.name))) return;
    setBusyId(f.id);
    try {
      await api.del(`/files/${f.id}`);
      setFiles((prev) => (prev ?? []).filter((x) => x.id !== f.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId("");
    }
  }

  const used = (files ?? []).reduce((s, f) => s + f.size, 0);

  return (
    <div>
      <Link href="/biblioteca" className="text-accent mb-4 inline-flex items-center gap-1 font-semibold">
        <ArrowLeft size={18} aria-hidden="true" /> {tx.back}
      </Link>
      <PageHeader icon={CloudArrowUp} title={tx.title} subtitle={tx.subtitle} />

      <div className="card mb-4 flex flex-wrap items-center gap-3 p-4">
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => upload(e.target.files)}
          aria-label={tx.choose}
        />
        <button className="btn-primary" disabled={!!progress} onClick={() => input.current?.click()}>
          <CloudArrowUp size={20} weight="bold" aria-hidden="true" /> {progress || tx.choose}
        </button>
        <p className="text-muted text-sm">{tx.hint}</p>
      </div>

      {error && (
        <ErrorBox
          message={error}
          onRetry={
            files
              ? undefined
              : () => {
                  setError("");
                  load();
                }
          }
        />
      )}
      {!files && !error && <Spinner />}
      {files && files.length === 0 && <p className="card text-muted p-4">{tx.empty}</p>}
      {files && files.length > 0 && (
        <>
          <ul className="card divide-border divide-y p-0">
            {files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <FileIcon size={26} weight="duotone" className="text-accent shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{f.name}</p>
                  <p className="text-muted text-xs">
                    {sizeText(f.size)} ·{" "}
                    {new Date(f.created_at).toLocaleString(lang === "pt" ? "pt-PT" : "es-ES", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                {ready?.id === f.id ? (
                  <button
                    className="btn-primary animate-pulse"
                    onClick={async () => {
                      if ((await sharePdf(ready.file)) === "done") setReady(null);
                    }}
                  >
                    <DownloadSimple size={18} weight="bold" aria-hidden="true" /> {tx.ready}
                  </button>
                ) : (
                  <button className="btn-secondary" disabled={busyId === f.id} onClick={() => download(f)}>
                    <DownloadSimple size={18} aria-hidden="true" /> {tx.download}
                  </button>
                )}
                <button
                  className="btn-ghost text-danger"
                  disabled={busyId === f.id}
                  onClick={() => remove(f)}
                  aria-label={`${tx.remove}: ${f.name}`}
                >
                  <Trash size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="text-muted mt-2 text-right text-xs">{tx.used((used / 1024 / 1024).toFixed(1))}</p>
        </>
      )}
    </div>
  );
}
