import { CLUB } from "@/lib/club";
import { ButtonLink, PageHead, SectionTitle, TextLink, Wrap } from "../ui";

const FACTS: [string, string][] = [
  ["Tam adı", CLUB.fullName],
  ["Yaranma ili", String(CLUB.founded)],
  ["Şəhər", CLUB.city],
  ["Rənglər", "Sarı və göy"],
  ["Ev stadionu", CLUB.stadium],
  ["Tutumu", "15 343 yer"],
  ["Stadionun açılışı", CLUB.stadiumOpened],
];

export function ClubScreen() {
  return (
    <>
      <PageHead title="Klub">
        <p className="max-w-prose">Azarkeşlər komandanı “Dağlılar” və “Sarı-göylər” adlandırır.</p>
      </PageHead>
      <Wrap className="grid gap-x-16 gap-y-12 py-8 md:grid-cols-2 md:py-12">
        <section>
          <SectionTitle>Klub haqqında</SectionTitle>
          <dl className="border-t-2 border-ink">
            {FACTS.map(([name, value]) => (
              <div key={name} className="grid grid-cols-[9.5rem_1fr] gap-4 border-b border-line py-3">
                <dt className="text-slate">{name}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <SectionTitle>Heyət</SectionTitle>
          <p className="border-t-2 border-ink pt-4 text-lg">
            Heyət siyahısı klub təsdiq etdikdən sonra burada görünəcək.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <ButtonLink href="/oyunlar/">Oyunlara bax</ButtonLink>
            <TextLink href="/xeberler/">Xəbərlər</TextLink>
            <TextLink href="/3d/">Stadiona 3D baxış</TextLink>
          </div>
        </section>
      </Wrap>
    </>
  );
}
