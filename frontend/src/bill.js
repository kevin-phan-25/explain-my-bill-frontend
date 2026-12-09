const fields = [
  ["balance", "Balance shown on this statement", /amount due|balance due|current balance due|total amount due|total due|pay this amount|patient balance due|patient balance|statement balance|please pay/],
  ["charges", "Billed charges", /total charges|total billed|total billed charges|billed charges|amount billed|original charges/],
  ["adjustments", "Adjustments", /total adjustments|adjustments|contractual adjustments?|insurance adjustments?|insurance discounts?/],
  ["insurance", "Insurance payments", /insurance payments?|insurance paid|plan paid|total insurance payments|paid by insurance/],
  ["patient", "Patient payments", /patient payments?|total patient payments|payments from patient/],
];

const money = /^(?<negative>[-−])?\s*\$?\s*(?<dollars>\d{1,3}(?:,\d{3})+|\d+)\.(?<cents>\d{2})$/;

function parseCents(text) {
  const credit = text.startsWith("(") && text.endsWith(")");
  const match = money.exec(credit ? text.slice(1, -1).trim() : text);
  if (!match || (credit && match.groups.negative)) return null;
  const value = Number(match.groups.dollars.replaceAll(",", "")) * 100 + Number(match.groups.cents);
  if (!Number.isSafeInteger(value)) return null;
  return credit || match.groups.negative ? -value : value;
}

export function analyzeStatement(pages) {
  const isEob = pages.some(page => page.lines.some(line => /^(?:explanation of benefits\b|this is not a bill\b)/i.test(line.trim())));
  const readableCount = pages.filter(page => page.lines.some(line => /[a-z]{2}/i.test(line))).length;
  const partial = readableCount > 0 && readableCount < pages.length;
  const amounts = fields.map(([id, label, labels]) => {
    const evidence = [];
    const prefix = new RegExp(`^(?:${labels.source})(?=\\s|:|\\$|$)\\s*:?\\s*`, "i");
    for (const page of pages) {
      for (const [index, raw] of page.lines.entries()) {
        const line = raw.trim();
        const match = prefix.exec(line);
        if (!match) continue;
        const amount = parseCents(line.slice(match[0].length));
        evidence.push({ page: page.number, line: index + 1, text: line, cents: amount });
      }
    }
    const values = new Set(evidence.map(item => item.cents));
    const balanceNeedsReview = id === "balance" && (isEob || partial);
    const found = evidence.length > 0 && values.size === 1 && !values.has(null) && !balanceNeedsReview;
    return {
      id,
      label,
      status: found ? "found" : evidence.length || balanceNeedsReview ? "review" : "missing",
      cents: found ? evidence[0].cents : null,
      evidence,
    };
  });
  return { readable: readableCount > 0, isEob, partial, amounts };
}
