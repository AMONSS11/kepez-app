"use client";

import { shortDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { Empty, ErrorNotice, Loading } from "../ui";
import { Table, TD } from "./shared";

const ACTIONS: Record<string, string> = {
  "create match": "oyun yaratdı",
  "update match": "oyunu dəyişdi",
  "price sector": "sektorun qiymətini dəyişdi",
  "plan sector": "sektorun oturacaq planını dəyişdi",
  "block seats": "yerləri bağladı",
  "unblock seats": "yerləri satışa qaytardı",
  "pay booking": "ödəniş qəbul etdi",
  "cancel booking": "sifarişi ləğv etdi",
  "create news": "xəbər yaratdı",
  "update news": "xəbəri dəyişdi",
  "update user": "istifadəçini dəyişdi",
};

export function JournalAdmin() {
  const { api } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.admin.audit(), [api]);
  if (!data) return loading ? <Loading /> : <ErrorNotice error={error} onRetry={reload} />;
  if (!data.length)
    return <Empty title="Hələ dəyişiklik edilməyib">Əməkdaşların etdiyi hər dəyişiklik burada qalır.</Empty>;
  return (
    <Table label="Dəyişikliklər" head={["Vaxt", "Əməkdaş", "Dəyişiklik"]}>
      {data.map((e) => (
        <tr key={e.id}>
          <td className={`${TD} whitespace-nowrap`}>{shortDateTime(e.at)}</td>
          <td className={`${TD} font-medium`}>{e.actor}</td>
          <td className={TD}>{ACTIONS[`${e.action} ${e.entity}`] ?? `${e.action} ${e.entity}`}</td>
        </tr>
      ))}
    </Table>
  );
}
