"use client";

import { useEffect, useState } from "react";
import type { Role, User } from "@/lib/contract";
import { dateOnly } from "@/lib/format";
import { ROLE_NAMES, ROLES } from "@/lib/roles";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { ConfirmButton } from "../confirm-button";
import { Button, Empty, ErrorNotice, Field, Loading } from "../ui";
import { Table, TD } from "./shared";

export function UsersAdmin() {
  const { api, user: me } = useSession();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const list = useLoad(() => api.admin.users(q), [api, q]);
  const act = useAction();
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  async function change(u: User, patch: { role?: Role; isActive?: boolean }) {
    const next = await act.run(() => api.admin.updateUser(u.id, patch));
    if (next) list.set((list.data ?? []).map((x) => (x.id === next.id ? next : x)));
  }
  return (
    <div className="space-y-6">
      <Field
        label="Axtarış"
        type="search"
        placeholder="Ad və ya e-poçt"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        className="max-w-sm"
      />
      <ErrorNotice error={act.error ?? list.error} onRetry={list.error && list.reload} />
      {list.loading && <Loading />}
      {list.data && !list.data.length && <Empty title="İstifadəçi tapılmadı" />}
      {list.data && list.data.length > 0 && (
        <Table label="İstifadəçilər" head={["Ad", "Rol", "Qeydiyyat", ""]}>
          {list.data.map((u) => (
            <tr key={u.id} className={u.isActive ? "" : "text-slate"}>
              <td className={TD}>
                <span className="font-bold">{u.fullName}</span>
                {!u.isActive && " (deaktiv)"}
                <span className="block text-sm text-slate">{u.email}</span>
              </td>
              <td className={TD}>
                <select
                  aria-label={`${u.fullName}: rol`}
                  value={u.role}
                  disabled={act.busy || u.id === me!.id}
                  onChange={(e) => change(u, { role: e.target.value as Role })}
                  className="min-h-10 rounded-sm border-2 border-line bg-white px-2 text-ink hover:border-slate disabled:bg-mist"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_NAMES[r]}
                    </option>
                  ))}
                </select>
              </td>
              <td className={`${TD} whitespace-nowrap`}>{dateOnly(u.createdAt)}</td>
              <td className={`${TD} text-right`}>
                {u.id === me!.id ? (
                  <span className="text-sm text-slate">Siz</span>
                ) : u.isActive ? (
                  <ConfirmButton
                    question="Hesab dərhal bağlanacaq."
                    yes="Deaktiv et"
                    busy={act.busy}
                    onConfirm={() => change(u, { isActive: false })}
                  >
                    Deaktiv et
                  </ConfirmButton>
                ) : (
                  <Button tone="outline" small busy={act.busy} onClick={() => change(u, { isActive: true })}>
                    Aktiv et
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
