"use client";

import { useEffect, useState } from "react";
import type { AdminBooking, BookingStatus } from "@/lib/contract";
import { money, shortDateTime } from "@/lib/format";
import { BOOKING_STATUS } from "@/lib/match-text";
import { useSession } from "@/lib/session";
import { useAction, useLoad } from "@/lib/use-load";
import { ConfirmButton } from "../confirm-button";
import { Button, Empty, ErrorNotice, Field, Loading, Select } from "../ui";
import { Table, TD } from "./shared";

export function BookingsAdmin() {
  const { api, can } = useSession();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<BookingStatus | "">("");
  const list = useLoad(() => api.admin.bookings({ q, status }), [api, q, status]);
  const act = useAction();
  const [working, setWorking] = useState("");

  // Search a moment after typing stops, not on every letter.
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  async function change(b: AdminBooking, work: () => Promise<AdminBooking>) {
    setWorking(b.id);
    const next = await act.run(work);
    setWorking("");
    if (next) list.set((list.data ?? []).map((x) => (x.id === next.id ? next : x)));
  }
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,24rem)_14rem]">
        <Field
          label="Axtarış"
          type="search"
          placeholder="Sifariş nömrəsi, ad və ya e-poçt"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <Select label="Vəziyyət" value={status} onChange={(e) => setStatus(e.target.value as BookingStatus | "")}>
          <option value="">Hamısı</option>
          {(Object.keys(BOOKING_STATUS) as BookingStatus[]).map((s) => (
            <option key={s} value={s}>
              {BOOKING_STATUS[s]}
            </option>
          ))}
        </Select>
      </div>
      <ErrorNotice error={act.error ?? list.error} onRetry={list.error && list.reload} />
      {list.loading && <Loading />}
      {list.data && !list.data.length && <Empty title="Sifariş tapılmadı">Axtarışı və ya vəziyyəti dəyişin.</Empty>}
      {list.data && list.data.length > 0 && (
        <Table label="Sifarişlər" head={["Sifariş", "Azarkeş", "Yerlər", "Məbləğ", "Vəziyyət", ""]}>
          {list.data.map((b) => (
            <tr key={b.id}>
              <td className={`${TD} whitespace-nowrap`}>
                <span className="font-bold tabular-nums">{b.reference}</span>
                <span className="block text-sm text-slate">{shortDateTime(b.createdAt)}</span>
              </td>
              <td className={TD}>
                {b.customerName}
                <span className="block text-sm text-slate">{b.customerEmail}</span>
              </td>
              <td className={TD}>
                {b.seats}
                <span className="block text-sm text-slate">{b.matchTitle}</span>
              </td>
              <td className={`${TD} whitespace-nowrap tabular-nums`}>{money(b.totalQepik)}</td>
              <td className={`${TD} whitespace-nowrap`}>{BOOKING_STATUS[b.status]}</td>
              <td className={`${TD} text-right`}>
                <span className="inline-flex flex-wrap justify-end gap-2">
                  {b.status === "awaiting_payment" && can("bookings.pay") && (
                    <Button small busy={working === b.id} onClick={() => change(b, () => api.admin.pay(b.id))}>
                      Ödənildi
                    </Button>
                  )}
                  {["held", "awaiting_payment", "confirmed"].includes(b.status) && can("bookings.cancel") && (
                    <ConfirmButton
                      question="Biletlər etibarsız olacaq."
                      yes="Ləğv et"
                      busy={working === b.id}
                      onConfirm={() => change(b, () => api.admin.cancel(b.id))}
                    >
                      Ləğv et
                    </ConfirmButton>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {list.data?.length === 100 && (
        <p className="text-slate">Son 100 sifariş göstərilir. Digərlərini axtarışla tapın.</p>
      )}
    </div>
  );
}
