/*
  Phones: the carton label is the form. Each line of the label is a box to type in or a list to pick
  from, and "Seal & send" sends it; no questions one at a time, no Next (mobile.css). Every box only
  writes into the desk's own fields (enquiryDeskClient.ts), so the sending, the checks and the label's
  own lines all stay as they are. Hidden on bigger screens.
*/
import { getCatalogue } from '@/data/catalogue';
import { t } from '@/i18n';

export function LabelForm() {
  const cat = getCatalogue();
  return (
    <div className="label__form" data-label-form="">
      <div className="lf__row">
        <span className="label__k">{t("From")}</span>
        <div className="lf__pair">
          <input className="lf__in" type="text" autoComplete="name" placeholder={t("Your name")} aria-label={t("Your name")} data-to="name" />
          <input className="lf__in" type="text" autoComplete="organization" placeholder={t("Company")} aria-label={t("Company")} data-to="company" />
        </div>
      </div>
      <div className="lf__row">
        <span className="label__k">{t("Contents")}</span>
        <select className="lf__in" aria-label={t("Contents")} data-to="family" defaultValue="">
          <option value="" disabled>{t("Choose a product family")}</option>
          {cat.families.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </div>
      <div className="lf__grid">
        <div className="lf__row">
          <span className="label__k">{t("Quantity")}</span>
          <select className="lf__in" aria-label={t("Quantity")} data-to="size" defaultValue="">
            <option value="" disabled>{t("Select…")}</option>
            <option value="Samples to try first">{t("Samples")} {t("to try first")}</option>
            <option value="A few cartons">{t("A few cartons")}</option>
            <option value="A pallet or more">{t("A pallet or more")}</option>
            <option value="Container loads">{t("Container loads")}</option>
          </select>
        </div>
        <div className="lf__row">
          <span className="label__k">{t("How often")}</span>
          <select className="lf__in" aria-label={t("How often")} data-to="often" defaultValue="">
            <option value="" disabled>{t("Select…")}</option>
            <option value="One-off">{t("One-off")}</option>
            <option value="Every month">{t("Every month")}</option>
            <option value="Every week">{t("Every week")}</option>
            <option value="Not sure yet">{t("Not sure yet")}</option>
          </select>
        </div>
      </div>
      <div className="lf__row">
        <span className="label__k">{t("Deliver to")}</span>
        <div className="lf__pair">
          <select className="lf__in" aria-label={t("Deliver to")} data-to="region" defaultValue="">
            <option value="" disabled>{t("Choose a region")}</option>
            <option value="Within the UAE">{t("Within the UAE")}</option>
            <option value="Elsewhere in the GCC">{t("Elsewhere in the GCC")}</option>
            <option value="Outside the GCC">{t("Outside the GCC")}</option>
          </select>
          <input className="lf__in" type="text" autoComplete="address-level2" placeholder={t("City and country")} aria-label={t("City and country")} data-to="city" />
        </div>
      </div>
      <div className="lf__row">
        <span className="label__k">{t("Reply by")}</span>
        <div className="lf__pair">
          <select className="lf__in" aria-label={t("Reply by")} data-to="channel" defaultValue="Email">
            <option value="Email">{t("Email")}</option>
            <option value="Phone call">{t("Call me")}</option>
            <option value="WhatsApp">{t("WhatsApp")}</option>
          </select>
          <input className="lf__in" type="email" autoComplete="email" placeholder={t("Email")} aria-label={t("Email")} data-to="email" />
          <input className="lf__in" type="tel" autoComplete="tel" placeholder={t("Phone / WhatsApp")} aria-label={t("Phone / WhatsApp")} data-to="phone" hidden />
        </div>
      </div>
      <div className="lf__row">
        <span className="label__k">{t("Notes")}</span>
        <input className="lf__in" type="text" placeholder={t("Sizes, printing, timeline…")} aria-label={t("Notes")} data-to="message" />
      </div>
      <p className="lf__msg mono" data-lf-msg="" role="alert"></p>
      <button type="button" className="btn btn--leaf lf__send" data-lf-send="">
        <span className="btn__text" data-text={t("Seal & send")}>{t("Seal & send")}</span>
      </button>
    </div>
  );
}
