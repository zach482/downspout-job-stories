import { phoneContact } from "@/lib/phone";

export function ContactActions({
  ctaUrl,
  ctaLabel,
  phone,
  town,
  sticky = false,
}: {
  ctaUrl: string;
  ctaLabel: string;
  phone: string;
  town?: string;
  sticky?: boolean;
}) {
  const contact = phoneContact(phone, town);
  return (
    <div className={sticky ? "mobile-cta" : "contact-actions"}>
      <a className="cta" href={ctaUrl}>
        {ctaLabel}
      </a>
      <p className="phone-desk">
        <a href={contact.tel}>{contact.display}</a>
      </p>
      <div className="reach">
        <a href={contact.tel}>Call</a>
        <a href={contact.sms}>Text</a>
      </div>
    </div>
  );
}
