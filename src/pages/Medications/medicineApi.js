
const RXNAV_BASE_URL = "https://rxnav.nlm.nih.gov/REST";

/** One entry per medicine: "paracetamol", "Paracetamol" and "Paracétamol" are the same name. */
export function uniqueNames(names) {
  const seen = new Map();
  names.filter(Boolean).forEach((name) => {
    const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    if (!seen.has(key)) seen.set(key, name.charAt(0).toUpperCase() + name.slice(1));
  });
  return [...seen.values()].slice(0, 8);
}

/** Spelling help for medicine names: RxNav (U.S. National Library of Medicine), free, no key. */
export async function searchMedicines(query) {
  const searchTerm = query.trim();

  if (searchTerm.length < 2) {
    return [];
  }

  try {
    const params = new URLSearchParams({
      term: searchTerm,
      maxEntries: "10",
      option: "1",
    });

    const response = await fetch(
      `${RXNAV_BASE_URL}/approximateTerm.json?${params}`
    );

    if (!response.ok) {
      return [];
    }

    const data = await response.json();

    const candidates = data.approximateGroup?.candidate ?? [];
    return uniqueNames(candidates.map((item) => item.name));
  } catch (error) {
    console.error("RxNav search failed:", error);
    return [];
  }
}
