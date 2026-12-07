"use client";

import {
  BookOpenText,
  Books,
  Broom,
  CloudArrowUp,
  GraduationCap,
  MagnifyingGlass,
  Student,
  Trash,
} from "@phosphor-icons/react";
import { GradientIcon } from "@/components/GradientIcon";
import { subjectLook } from "@/components/subjectLook";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { DocumentList } from "@/components/DocumentList";
import { SubjectForm } from "@/components/SubjectForm";
import { ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { localSourceHref } from "@/components/Sources";
import { UploadZone } from "@/components/UploadZone";
import { api, errorMessage } from "@/lib/api";
import { useLang, useT } from "@/lib/i18n";
import type { DocumentItem, Source, Subject } from "@/lib/types";

const YEARS = [1, 2, 3, 4] as const;

/** Marca en el texto las palabras buscadas (sin tildes ni mayúsculas). */
function Highlighted({ text, words }: { text: string; words: string[] }) {
  // Una letra sin tilde por cada letra del original: así las posiciones coinciden.
  const flat = [...text]
    .map(
      (ch) =>
        ch
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()[0] ?? ch,
    )
    .join("");
  const marks: [number, number][] = [];
  for (const w of words) {
    const needle = w
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (needle.length < 2) continue;
    for (let i = flat.indexOf(needle); i >= 0; i = flat.indexOf(needle, i + needle.length))
      marks.push([i, i + needle.length]);
  }
  marks.sort((x, y) => x[0] - y[0]);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [s, e] of marks) {
    if (s < at) continue;
    parts.push(text.slice(at, s), <mark key={s}>{text.slice(s, e)}</mark>);
    at = e;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

interface SummaryHit {
  document_id: string;
  title: string;
  snippet: string;
}

/**
 * Buscador: en los apuntes (en portugués; también en la biblioteca de referencia) y en los resúmenes
 * (en el idioma de la web, así encuentra también lo que escriba en español). Se puede limitar a una asignatura.
 */
function SearchBox({ subjects }: { subjects: Subject[] }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [results, setResults] = useState<{ notes: Source[]; summaries: SummaryHit[] } | null>(null);
  const [searched, setSearched] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const query = q.trim();
    if (query.length < 2) return;
    setLoading(true);
    setError("");
    const params = `q=${encodeURIComponent(query)}${subjectId ? `&subject_id=${subjectId}` : ""}`;
    try {
      const [notes, found] = await Promise.all([
        api.get<Source[]>(`/search?${params}`),
        api.get<{ summaries: SummaryHit[] }>(`/find?${params}`).catch(() => ({ summaries: [] })),
      ]);
      setResults({ notes, summaries: found.summaries });
      setSearched(query.split(/\s+/));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mb-8">
      <form onSubmit={search} className="flex flex-wrap gap-2" role="search">
        <input
          className="input min-w-0 flex-1 basis-60"
          type="search"
          placeholder={t.library.searchPlaceholder}
          aria-label={t.library.searchLabel}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (!e.target.value) setResults(null);
          }}
        />
        {subjects.length > 1 && (
          <select
            className="input w-auto max-w-[14rem]"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label={t.library.searchIn}
          >
            <option value="">{t.library.allSubjects}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <button className="btn-secondary shrink-0" disabled={loading}>
          {loading ? (
            "…"
          ) : (
            <>
              <MagnifyingGlass size={18} weight="bold" aria-hidden="true" /> {t.library.search}
            </>
          )}
        </button>
      </form>
      {error && <p className="text-danger mt-2 text-sm">{error}</p>}
      {results && (
        <div className="mt-3 space-y-4">
          {results.notes.length === 0 && results.summaries.length === 0 && (
            <p className="text-muted">{t.library.noResults}</p>
          )}
          {results.notes.length > 0 && (
            <section>
              <p className="text-muted mb-2 text-xs font-semibold tracking-wide uppercase">
                {t.library.inNotes(results.notes.length)}
              </p>
              <ul className="space-y-2">
                {results.notes.map((r) => (
                  <li key={r.chunk_id}>
                    <Link
                      href={localSourceHref(r)}
                      className={`card card-hover block p-3 ${r.kind === "referencia" ? "bg-warning-soft" : ""}`}
                    >
                      <p className="text-sm font-semibold">
                        {r.kind === "referencia" && <span>📚 {t.reference.badge(r.org ?? "IAEA / EFRS")} · </span>}
                        {r.document_title}
                        {r.page ? (
                          <span className="text-muted font-normal">
                            {" "}
                            · {t.library.page} {r.page}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-muted mt-1 text-sm">
                        <Highlighted text={r.excerpt} words={searched} />
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.summaries.length > 0 && (
            <section>
              <p className="text-muted mb-2 text-xs font-semibold tracking-wide uppercase">
                {t.library.inSummaries(results.summaries.length)}
              </p>
              <ul className="space-y-2">
                {results.summaries.map((r) => (
                  <li key={r.document_id}>
                    <Link href={`/documento/${r.document_id}#resumen`} className="card card-hover block p-3">
                      <p className="text-sm font-semibold">📝 {r.title}</p>
                      <p className="text-muted mt-1 text-sm">
                        <Highlighted text={r.snippet} words={searched} />
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default function LibraryPage() {
  const t = useT();
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [unassigned, setUnassigned] = useState<DocumentItem[]>([]);
  const [year, setYear] = useState<number | "none">(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem("library-year") : null;
      return saved === "none" ? "none" : saved ? Number(saved) : 1;
    } catch {
      return 1;
    }
  });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  // Al cambiar de idioma se vuelven a pedir los datos (p. ej., los nombres de las asignaturas).
  const lang = useLang();
  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([
        api.get<Subject[]>("/subjects"),
        api.get<DocumentItem[]>("/documents?subject_id=none"),
      ]);
      setSubjects(s);
      setUnassigned(d);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    // El estado solo cambia después de la petición (tras el await), no de forma síncrona.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load, lang]);

  // Cuando se asigna un archivo sin asignatura, sale de esta lista y sube el contador de la asignatura.
  function onAssigned(doc: DocumentItem) {
    setUnassigned((list) => list.filter((d) => d.id !== doc.id));
    setSubjects(
      (subs) =>
        subs?.map((s) => (s.id === doc.subject_id ? { ...s, document_count: (s.document_count ?? 0) + 1 } : s)) ?? subs,
    );
  }

  function chooseYear(y: number | "none") {
    setYear(y);
    try {
      localStorage.setItem("library-year", String(y));
    } catch {
      /* se ignora */
    }
  }

  // Asignaturas sin ningún archivo (p. ej., las de ejemplo que se crean al principio).
  const emptySubjects = (subjects ?? []).filter((s) => !s.document_count);

  async function deleteSubject(subject: Subject) {
    if (!confirm(t.subject.confirmDelete(subject.name))) return;
    try {
      await api.del(`/subjects/${subject.id}`);
      setSubjects((list) => list?.filter((x) => x.id !== subject.id) ?? list);
      // Si tenía archivos, pasan a "sin asignatura".
      if (subject.document_count) load();
    } catch (err) {
      alert(errorMessage(err));
    }
  }

  async function clearEmpty() {
    if (!confirm(t.library.confirmClearEmpty(emptySubjects.length))) return;
    try {
      await Promise.all(emptySubjects.map((s) => api.del(`/subjects/${s.id}`)));
      const removed = new Set(emptySubjects.map((s) => s.id));
      setSubjects((list) => list?.filter((x) => !removed.has(x.id)) ?? list);
    } catch (err) {
      alert(errorMessage(err));
      load();
    }
  }

  const visible = (subjects ?? []).filter((s) => (year === "none" ? !s.year : s.year === year));
  const hasNoYear = (subjects ?? []).some((s) => !s.year);
  const tabClass = (active: boolean) =>
    `min-h-10 rounded-lg px-4 text-sm font-medium whitespace-nowrap ${active ? "bg-surface text-text shadow-sm" : "text-muted"}`;

  return (
    <>
      <PageHeader
        icon={Books}
        title={t.library.title}
        subtitle={t.library.subtitle}
        actions={
          <Link href="/notas" className="btn-secondary">
            <Student size={18} weight="duotone" aria-hidden="true" /> {t.grades.title}
          </Link>
        }
      />

      <SearchBox subjects={subjects ?? []} />

      {/* Radiopaedia: temas de radiología explicados, con el artículo original */}
      <Link href="/radiopaedia" className="card card-hover mb-8 flex items-center gap-4 p-4 sm:p-5">
        <GradientIcon icon={BookOpenText} tone="violet" size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{t.tools.radiopaedia.title}</h2>
          <p className="text-muted mt-0.5 text-sm">{t.tools.radiopaedia.subtitle}</p>
        </div>
        <span className="btn-secondary shrink-0">{t.tools.radiopaedia.open}</span>
      </Link>

      {/* Mi nube: pasar archivos entre el iPad, el móvil y el ordenador */}
      <Link href="/nube" className="card card-hover mb-8 flex items-center gap-4 p-4 sm:p-5">
        <GradientIcon icon={CloudArrowUp} tone="blue" size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{lang === "pt" ? "A minha nuvem" : "Mi nube"}</h2>
          <p className="text-muted mt-0.5 text-sm">
            {lang === "pt"
              ? "Passa ficheiros do iPad para o computador (Word, PDF, fotos…)."
              : "Pasa archivos del iPad al ordenador (Word, PDF, fotos…)."}
          </p>
        </div>
        <span className="btn-secondary shrink-0">Abrir</span>
      </Link>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">{t.library.upload}</h2>
        <UploadZone subjectId={null} onUploaded={(doc) => setUnassigned((list) => [doc, ...list])} />
        <p className="text-muted mt-2 text-sm">{t.library.uploadTip}</p>
      </section>

      {unassigned.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold">{t.library.unassigned}</h2>
          <DocumentList
            docs={unassigned}
            setDocs={setUnassigned}
            onAssigned={onAssigned}
            subjects={subjects ?? []}
            reorderable
          />
        </section>
      )}

      {error && (
        <ErrorBox
          message={error}
          onRetry={() => {
            setError("");
            load();
          }}
        />
      )}
      {!subjects && !error && <Spinner label={t.library.loadingSubjects} />}

      {subjects && (
        <section>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div
              className="bg-surface-2 flex gap-1 overflow-x-auto rounded-xl p-1"
              role="tablist"
              aria-label={t.library.year}
            >
              {YEARS.map((y) => (
                <button
                  key={y}
                  role="tab"
                  aria-selected={year === y}
                  className={tabClass(year === y)}
                  onClick={() => chooseYear(y)}
                >
                  {t.library.yearN(y)}
                </button>
              ))}
              {hasNoYear && (
                <button
                  role="tab"
                  aria-selected={year === "none"}
                  className={tabClass(year === "none")}
                  onClick={() => chooseYear("none")}
                >
                  {t.library.other}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {emptySubjects.length > 0 && (
                <button className="btn-ghost text-sm" onClick={clearEmpty}>
                  <Broom size={18} weight="duotone" aria-hidden="true" /> {t.library.clearEmpty}
                </button>
              )}
              <button className="btn-secondary" onClick={() => setAdding(true)}>
                {t.library.newSubject}
              </button>
            </div>
          </div>

          {adding && (
            <div className="mb-4">
              <SubjectForm
                initial={{ year: year === "none" ? null : year }}
                submitLabel={t.common.create}
                onCancel={() => setAdding(false)}
                onSubmit={async (data) => {
                  try {
                    const created = await api.post<Subject>("/subjects", data);
                    setSubjects((s) => [...(s ?? []), { ...created, document_count: 0 }]);
                    setAdding(false);
                    chooseYear(created.year ?? "none");
                  } catch (err) {
                    alert(errorMessage(err));
                  }
                }}
              />
            </div>
          )}

          {visible.length === 0 ? (
            <p className="card text-muted p-6 text-center">{t.library.noSubjectsYear}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((s) => (
                <li key={s.id} className="relative">
                  <Link
                    href={`/asignatura/${s.id}`}
                    className="card card-hover flex h-full flex-col gap-4 overflow-hidden p-0"
                  >
                    <span className={`h-1.5 w-full ${subjectLook(s).bar}`} aria-hidden="true" />
                    <div className="flex items-start gap-3 px-4 pr-12">
                      <GradientIcon icon={subjectLook(s).icon} tone={subjectLook(s).tone} />
                      <p className="font-display pt-2 leading-snug font-bold">{s.name}</p>
                    </div>
                    <div className="text-muted mt-auto flex items-center justify-between px-4 pb-4 text-sm">
                      <span>{s.area ? t.areas[s.area] : ""}</span>
                      <span className="bg-surface-2 rounded-full px-2.5 py-0.5 text-xs font-medium">
                        {t.library.files(s.document_count ?? 0)}
                      </span>
                    </div>
                  </Link>
                  <button
                    className="btn-ghost absolute top-4 right-2 px-2"
                    aria-label={t.library.deleteSubject(s.name)}
                    onClick={() => deleteSubject(s)}
                  >
                    <Trash size={18} weight="duotone" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="mt-10">
        <Link href="/referencia" className="card card-hover flex items-center gap-4 p-5">
          <GradientIcon icon={GraduationCap} tone="teal" />
          <div>
            <p className="font-semibold">{t.reference.title}</p>
            <p className="text-muted text-sm">{t.reference.cardText}</p>
          </div>
        </Link>
      </section>
    </>
  );
}
