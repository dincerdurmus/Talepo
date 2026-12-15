import { getCategoryById, resolveCategoryQuestionContract } from "@/lib/request-category-engine";
import { syncFromText } from "@/lib/request-composer/sync";
import { resolveSchemaCategory } from "@/lib/request-understanding/activation-bridge";

type QuickQuestion = { prompt: string; choices: { label: string; text: string }[] };

export type HomeSummary = {
  rows: [string, string][];
  question?: QuickQuestion;
  note?: string;
};

// Read-only projection. Each revision starts fresh, so deleted facts never survive.
// A choice only appends editable text. No category override travels to /talep.
export function homeRequestSummary(text: string): HomeSummary {
  const { state } = syncFromText(null, text);
  const { fields, understanding } = state;
  const schema = resolveSchemaCategory(understanding);
  if (understanding.requestScope?.value?.startsWith("UNSUPPORTED_")) {
    return { rows: [], note: "Talebin kapsamını kontrol edin. Devam ettiğinizde ayrıntıları görebilirsiniz." };
  }
  const category = schema.displayLabelSafe ? getCategoryById(schema.categoryId) : null;
  const rows: HomeSummary["rows"] = [];
  const value = (key: string) => {
    const field = fields[key];
    if (field?.kind === "ANY") return "Fark etmez";
    return field?.kind === "VALUE" ? field.value?.trim() : undefined;
  };
  if (category) {
    rows.push(["Kategori", category.label]);
    const product = value("productType") || value("serviceType") || value("applianceType");
    if (product) rows.push([category.id === "services" ? "Hizmet" : "Ürün", product]);
    const model = [value("brand"), value("model")].filter(Boolean).join(" ");
    if (model && model !== product) rows.push(["Marka / model", model]);
  }
  const quantity = understanding.quantity?.value;
  if (quantity?.value != null && value("quantity")) {
    rows.push(["Miktar", [quantity.value.toLocaleString("tr-TR"), quantity.unit].filter(Boolean).join(" ")]);
  }
  for (const [key, label] of [["city", "Şehir"], ["condition", "Durum"], ["boxPrintCoverage", "Baskı"]]) {
    const answer = value(key);
    if (answer) rows.push([label, answer]);
  }
  if (!category && understanding.requestSubject.name?.evidence?.includes("wedding-favor")) {
    rows.unshift(["Ürün", understanding.requestSubject.name.value]);
    return { rows, note: "Yalnızca kutu veya etiket arıyorsanız metne ekleyin. Nikâh şekeri için kategori seçmeden de devam edebilirsiniz." };
  }
  if (!category) {
    return { rows, note: "Kategori henüz netleşmedi. Birkaç ayrıntı ekleyebilir veya sonraki adımda kategori seçebilirsiniz." };
  }
  const contract = resolveCategoryQuestionContract({
    categoryId: category.id, productType: value("productType"), needType: value("needType"),
  });
  const coverage = contract?.questions.find(q => q.fieldKey === "boxPrintCoverage");
  if (coverage && !value("boxPrintCoverage") && !value("printType") && !value("printMethod")) {
    return { rows, question: {
      prompt: "Kutuda nasıl bir baskı istiyorsunuz?",
      choices: [{ label: "Tek renk", text: "Tek renk baskılı." }, { label: "Baskısız", text: "Baskısız." }],
    } };
  }
  if (category.id === "automotive" && value("needType") === "vehicle" && !value("condition")) {
    return { rows, question: {
      prompt: "Araç için durum tercihiniz var mı?",
      choices: [
        { label: "Sıfır", text: "Sıfır." }, { label: "İkinci el", text: "İkinci el." },
        { label: "Fark etmez", text: "Durum fark etmez." },
      ],
    } };
  }
  return { rows, note: "Sonraki adımda ayrıntıları kontrol edebilir, fotoğraf ekleyebilirsiniz." };
}
