import { ButtonLink, Empty, PageHead, Wrap } from "@/components/ui";

export default function NotFound() {
  return (
    <>
      <PageHead title="Səhifə tapılmadı" />
      <Wrap className="py-10">
        <Empty title="Bu ünvanda heç nə yoxdur" action={<ButtonLink href="/">Əsas səhifə</ButtonLink>} />
      </Wrap>
    </>
  );
}
