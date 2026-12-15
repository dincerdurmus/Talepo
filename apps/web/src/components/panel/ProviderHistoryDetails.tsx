import {
  FULFILMENT_QUESTIONS,
  HISTORY_WINDOW_DAYS,
  MIN_HISTORY_BUYERS,
  type ProviderHistory,
} from "@/lib/offer/provider-trust";

const rows = [
  { key: "repeat", label: "Tekrar tercih eden alıcılar" },
  ...FULFILMENT_QUESTIONS,
] as const;

export function ProviderHistoryDetails({ history }: { history?: ProviderHistory }) {
  if (!history) return null;
  return (
    <details className="basis-full text-xs text-teal-950/80">
      <summary className="cursor-pointer font-medium text-teal-800">
        Alıcı deneyimi · {history.repeat.total} farklı alıcı
      </summary>
      <dl className="mt-2 max-w-prose divide-y divide-teal-900/10">
        {rows.map(({ key, label }) => {
          const share = history[key];
          return (
            <div key={key} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-1.5">
              <dt>{label}</dt>
              <dd className="font-medium tabular-nums">
                {share
                  ? `%${Math.round(100 * share.yes / share.total)} · ${share.yes}/${share.total}`
                  : "Yeterli yanıt yok"}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-2 max-w-prose leading-5">
        Son {HISTORY_WINDOW_DAYS} günde iki tarafın da tamamlandığını onayladığı işlemleri sayıyoruz.
        İki veya daha fazla farklı talepte aynı satıcıyla çalışan alıcıları tekrar tercih edenler olarak gösteriyoruz.
      </p>
      <p className="mt-1 max-w-prose leading-5">
        Diğer oranlar, her soru için en az {MIN_HISTORY_BUYERS} farklı alıcının yayımlanmış son yanıtına
        dayanır. Atlanan sorular sayılmaz. Sorun çözümü oranı, sorun yaşayan alıcıların beyanına dayanır.
      </p>
    </details>
  );
}
