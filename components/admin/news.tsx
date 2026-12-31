"use client";

import { useState } from "react";
import type { NewsInput, NewsItem } from "@/lib/contract";
import { dateOnly } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { Button, Empty, ErrorNotice, Field, Loading, Notice, TextArea } from "../ui";
import { Table, TD } from "./shared";

const BLANK: NewsInput = { title: "", summary: "", body: "", status: "draft" };

export function NewsAdmin() {
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.admin.news(), [api]);
  const [editing, setEditing] = useState<{ id: string | null; input: NewsInput }>();
  const [saved, setSaved] = useState("");
  if (editing) {
    return (
      <NewsForm
        {...editing}
        onClose={() => setEditing(undefined)}
        onSaved={(n) => {
          setEditing(undefined);
          setSaved(n.status === "published" ? "Xəbər dərc edildi." : "Qaralama yadda saxlanıldı.");
          void reload();
        }}
      />
    );
  }
  return (
    <div className="space-y-6">
      <Button
        onClick={() => {
          setSaved("");
          setEditing({ id: null, input: BLANK });
        }}
      >
        Yeni xəbər
      </Button>
      {saved && <Notice tone="good">{saved}</Notice>}
      <ErrorNotice error={error} onRetry={reload} />
      {loading && <Loading />}
      {data && !data.length && <Empty title="Hələ xəbər yoxdur" />}
      {data && data.length > 0 && (
        <Table label="Xəbərlər" head={["Başlıq", "Vəziyyət", ""]}>
          {data.map((n) => (
            <tr key={n.id}>
              <td className={`${TD} font-bold`}>{n.title}</td>
              <td className={`${TD} whitespace-nowrap`}>
                {n.status === "draft" ? "Qaralama" : n.publishedAt && dateOnly(n.publishedAt)}
              </td>
              <td className={`${TD} text-right`}>
                <Button
                  tone="outline"
                  small
                  aria-label={`${n.title}: dəyiş`}
                  onClick={() => {
                    setSaved("");
                    setEditing({
                      id: n.id,
                      input: { title: n.title, summary: n.summary, body: n.body, status: n.status },
                    });
                  }}
                >
                  Dəyiş
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function NewsForm({
  id,
  input,
  onClose,
  onSaved,
}: {
  id: string | null;
  input: NewsInput;
  onClose(): void;
  onSaved(n: NewsItem): void;
}) {
  const { api } = useSession();
  const [form, setForm] = useState(input);
  const save = useAction();
  const errors = save.error?.fields ?? {};
  const submit = async (status: NewsInput["status"]) => {
    const n = await save.run(() => api.admin.saveNews(id, { ...form, status }));
    if (n) onSaved(n);
  };
  return (
    <form
      className="max-w-2xl space-y-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit("published");
      }}
    >
      <Field
        label="Başlıq"
        maxLength={160}
        value={form.title}
        error={errors.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
      />
      <TextArea
        label="Qısa məzmun"
        rows={2}
        maxLength={400}
        value={form.summary}
        error={errors.summary}
        hint="Xəbərlər siyahısında görünür."
        onChange={(e) => setForm({ ...form, summary: e.target.value })}
      />
      <TextArea
        label="Mətn"
        rows={10}
        value={form.body}
        error={errors.body}
        hint="Abzaslar arasında boş sətir qoyun."
        onChange={(e) => setForm({ ...form, body: e.target.value })}
      />
      {save.error && !Object.keys(errors).length && <ErrorNotice error={save.error} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={save.busy}>
          {input.status === "published" ? "Dəyişikliyi dərc et" : "Dərc et"}
        </Button>
        <Button tone="outline" disabled={save.busy} onClick={() => submit("draft")}>
          {input.status === "published" ? "Dərcdən çıxar" : "Qaralama kimi saxla"}
        </Button>
        <Button tone="outline" onClick={onClose}>
          Geri
        </Button>
      </div>
    </form>
  );
}
