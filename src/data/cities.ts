/**
 * Pakistani city reference data, seeded into the `City` collection on first use
 * (`ensureCities()` in src/services/shipping/cities.ts). Admins can edit the DB copy later.
 *
 * Columns: name, province code, geographic zone, flags, aliases.
 *  - zone (`CityZone`): north = ICT, KP, GB, AJK and the Rawalpindi division; central = rest of
 *    Punjab; south = Sindh; west = Balochistan. Same city / same zone / cross zone pricing is
 *    derived from it.
 *  - flags: "M" = major city (PostEx and Trax deliver only to major cities — blueprint §6);
 *    "R" = remote area (AJK, Gilgit-Baltistan, most of Balochistan, ex-FATA, Chitral/Kohistan):
 *    Rs 150 surcharge and only the nationwide couriers (TCS, Leopards, M&P).
 *  - aliases: lowercase spellings people type ("pindi", "isb", "khi").
 */
import type { CityZone, Courier } from "@/constants/couriers";
import type { Province } from "@/constants/geo";

const P: Record<string, Province> = {
  P: "Punjab",
  S: "Sindh",
  K: "Khyber Pakhtunkhwa",
  B: "Balochistan",
  I: "Islamabad Capital Territory",
  G: "Gilgit-Baltistan",
  A: "Azad Jammu and Kashmir",
};

type Row = [name: string, province: keyof typeof P, zone: CityZone, flags: string, aliases?: string[]];

const ROWS: Row[] = [
  // Islamabad
  ["Islamabad", "I", "north", "M", ["isb", "isl", "islamabd", "islambad", "isloo"]],
  // Punjab — north (Rawalpindi division)
  ["Rawalpindi", "P", "north", "M", ["pindi", "rwp", "rawalpndi", "rawal pindi", "pindi cantt"]],
  ["Wah Cantt", "P", "north", "M", ["wah", "wah cantonment"]],
  ["Taxila", "P", "north", "M"],
  ["Attock", "P", "north", "", ["campbellpur", "atock"]],
  ["Jhelum", "P", "north", "M", ["jehlum"]],
  ["Chakwal", "P", "north", ""],
  ["Talagang", "P", "north", ""],
  ["Murree", "P", "north", "", ["mari"]],
  // Punjab — central & south
  ["Lahore", "P", "central", "M", ["lhr", "lahor", "lhe", "lahore cantt"]],
  ["Faisalabad", "P", "central", "M", ["fsd", "faisalbad", "lyallpur", "faislabad"]],
  ["Multan", "P", "central", "M", ["mux", "multaan", "mltn"]],
  ["Gujranwala", "P", "central", "M", ["grw", "gujranwalla", "gujranwala cantt"]],
  ["Sialkot", "P", "central", "M", ["skt", "sailkot"]],
  ["Bahawalpur", "P", "central", "M", ["bwp", "bahawalpure"]],
  ["Sargodha", "P", "central", "M", ["sgd"]],
  ["Sheikhupura", "P", "central", "M", ["shekhupura", "skp"]],
  ["Jhang", "P", "central", "M"],
  ["Rahim Yar Khan", "P", "central", "M", ["ryk", "rahimyar khan", "rahim yar"]],
  ["Gujrat", "P", "central", "M", ["gujarat"]],
  ["Kasur", "P", "central", "M", ["qasur"]],
  ["Sahiwal", "P", "central", "M"],
  ["Okara", "P", "central", "M"],
  ["Dera Ghazi Khan", "P", "central", "M", ["dgk", "dg khan", "d.g. khan", "d g khan"]],
  ["Chiniot", "P", "central", ""],
  ["Kamoke", "P", "central", ""],
  ["Mandi Bahauddin", "P", "central", "", ["mbdin", "mandi bahaudin", "m.b.din"]],
  ["Sadiqabad", "P", "central", ""],
  ["Khanewal", "P", "central", ""],
  ["Hafizabad", "P", "central", ""],
  ["Muzaffargarh", "P", "central", ""],
  ["Khanpur", "P", "central", ""],
  ["Gojra", "P", "central", ""],
  ["Bahawalnagar", "P", "central", ""],
  ["Muridke", "P", "central", ""],
  ["Pakpattan", "P", "central", "", ["pak pattan"]],
  ["Jaranwala", "P", "central", ""],
  ["Chishtian", "P", "central", ""],
  ["Daska", "P", "central", ""],
  ["Vehari", "P", "central", ""],
  ["Kamalia", "P", "central", ""],
  ["Burewala", "P", "central", ""],
  ["Arifwala", "P", "central", ""],
  ["Toba Tek Singh", "P", "central", "", ["tts", "toba"]],
  ["Narowal", "P", "central", ""],
  ["Mianwali", "P", "central", ""],
  ["Bhakkar", "P", "central", ""],
  ["Layyah", "P", "central", ""],
  ["Khushab", "P", "central", ""],
  ["Lodhran", "P", "central", ""],
  ["Rajanpur", "P", "central", ""],
  ["Nankana Sahib", "P", "central", "", ["nankana"]],
  ["Wazirabad", "P", "central", ""],
  ["Kot Addu", "P", "central", ""],
  ["Jampur", "P", "central", ""],
  ["Hasilpur", "P", "central", ""],
  ["Pattoki", "P", "central", ""],
  ["Shakargarh", "P", "central", ""],
  ["Pindi Bhattian", "P", "central", ""],
  ["Mian Channu", "P", "central", "", ["mian channun"]],
  ["Kharian", "P", "central", ""],
  ["Lalamusa", "P", "central", "", ["lala musa"]],
  ["Ahmedpur East", "P", "central", "", ["ahmadpur east", "ahmedpur"]],
  ["Fort Abbas", "P", "central", ""],
  // Sindh
  ["Karachi", "S", "south", "M", ["khi", "karachy", "krachi", "karachi east", "karachi west", "karachi south", "karachi central"]],
  ["Hyderabad", "S", "south", "M", ["hyd", "hdd", "hyderabad sindh"]],
  ["Sukkur", "S", "south", "M"],
  ["Larkana", "S", "south", "M"],
  ["Nawabshah", "S", "south", "M", ["shaheed benazirabad", "benazirabad"]],
  ["Mirpur Khas", "S", "south", "M", ["mirpurkhas"]],
  ["Jacobabad", "S", "south", ""],
  ["Shikarpur", "S", "south", ""],
  ["Khairpur", "S", "south", ""],
  ["Dadu", "S", "south", ""],
  ["Tando Adam", "S", "south", ""],
  ["Tando Allahyar", "S", "south", ""],
  ["Badin", "S", "south", ""],
  ["Thatta", "S", "south", ""],
  ["Sanghar", "S", "south", ""],
  ["Ghotki", "S", "south", ""],
  ["Kandhkot", "S", "south", ""],
  ["Kashmore", "S", "south", ""],
  ["Umerkot", "S", "south", ""],
  ["Mithi", "S", "south", "", ["tharparkar"]],
  ["Matiari", "S", "south", ""],
  ["Kotri", "S", "south", ""],
  ["Jamshoro", "S", "south", ""],
  ["Naushahro Feroze", "S", "south", "", ["naushero feroze"]],
  ["Moro", "S", "south", ""],
  ["Hala", "S", "south", ""],
  // Khyber Pakhtunkhwa
  ["Peshawar", "K", "north", "M", ["psh", "pesh", "pew", "peshawer"]],
  ["Mardan", "K", "north", "M"],
  ["Abbottabad", "K", "north", "M", ["atd", "abbotabad", "abtabad"]],
  ["Mingora", "K", "north", "M", ["swat", "saidu sharif", "mingaora"]],
  ["Kohat", "K", "north", "M"],
  ["Dera Ismail Khan", "K", "north", "M", ["dik", "di khan", "d.i. khan", "d i khan"]],
  ["Nowshera", "K", "north", "M"],
  ["Mansehra", "K", "north", ""],
  ["Charsadda", "K", "north", ""],
  ["Swabi", "K", "north", ""],
  ["Bannu", "K", "north", ""],
  ["Haripur", "K", "north", ""],
  ["Risalpur", "K", "north", ""],
  ["Timergara", "K", "north", "", ["lower dir"]],
  ["Batkhela", "K", "north", ""],
  ["Karak", "K", "north", ""],
  ["Lakki Marwat", "K", "north", ""],
  ["Hangu", "K", "north", ""],
  ["Tank", "K", "north", ""],
  ["Batagram", "K", "north", ""],
  ["Daggar", "K", "north", "", ["buner"]],
  ["Dir", "K", "north", "R", ["upper dir"]],
  ["Chitral", "K", "north", "R"],
  ["Dasu", "K", "north", "R", ["kohistan"]],
  ["Alpuri", "K", "north", "R", ["shangla"]],
  // ex-FATA (merged tribal districts) — remote
  ["Khar", "K", "north", "R", ["bajaur"]],
  ["Parachinar", "K", "north", "R", ["kurram"]],
  ["Miranshah", "K", "north", "R", ["north waziristan", "miran shah"]],
  ["Wana", "K", "north", "R", ["south waziristan"]],
  ["Landi Kotal", "K", "north", "R", ["khyber", "landikotal"]],
  ["Jamrud", "K", "north", "R"],
  ["Ghallanai", "K", "north", "R", ["mohmand"]],
  ["Kalaya", "K", "north", "R", ["orakzai"]],
  // Balochistan — Quetta and Hub are regular; the rest is remote
  ["Quetta", "B", "west", "M", ["qta", "queta", "kwetta"]],
  ["Hub", "B", "west", "", ["hub chowki", "hub city"]],
  ["Gwadar", "B", "west", "R", ["gawadar"]],
  ["Turbat", "B", "west", "R", ["kech"]],
  ["Khuzdar", "B", "west", "R"],
  ["Chaman", "B", "west", "R"],
  ["Sibi", "B", "west", "R"],
  ["Zhob", "B", "west", "R"],
  ["Loralai", "B", "west", "R"],
  ["Dera Murad Jamali", "B", "west", "R", ["dm jamali", "naseerabad"]],
  ["Dera Allah Yar", "B", "west", "R", ["jaffarabad"]],
  ["Usta Muhammad", "B", "west", "R"],
  ["Kalat", "B", "west", "R"],
  ["Mastung", "B", "west", "R"],
  ["Nushki", "B", "west", "R"],
  ["Pishin", "B", "west", "R"],
  ["Panjgur", "B", "west", "R"],
  ["Kharan", "B", "west", "R"],
  ["Dalbandin", "B", "west", "R", ["chagai"]],
  // Gilgit-Baltistan — remote
  ["Gilgit", "G", "north", "R"],
  ["Skardu", "G", "north", "R"],
  ["Aliabad", "G", "north", "R", ["hunza", "karimabad"]],
  ["Chilas", "G", "north", "R", ["diamer"]],
  ["Gahkuch", "G", "north", "R", ["ghizer"]],
  ["Khaplu", "G", "north", "R", ["ghanche"]],
  ["Astore", "G", "north", "R"],
  // Azad Jammu and Kashmir — remote
  ["Muzaffarabad", "A", "north", "R", ["mzd", "muzafarabad"]],
  ["Mirpur (AJK)", "A", "north", "R", ["mirpur", "mirpur ajk", "mirpur azad kashmir", "new mirpur"]],
  ["Kotli", "A", "north", "R"],
  ["Bhimber", "A", "north", "R"],
  ["Rawalakot", "A", "north", "R", ["poonch"]],
  ["Bagh", "A", "north", "R"],
  ["Pallandri", "A", "north", "R", ["sudhnoti"]],
  ["Hattian Bala", "A", "north", "R", ["hattian"]],
];

export interface CitySeed {
  name: string;
  slug: string;
  province: Province;
  zone: CityZone;
  isRemote: boolean;
  isMajor: boolean;
  aliases: string[];
  servicedBy: Courier[];
}

export function slugifyCity(name: string): string {
  return name
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Nationwide couriers deliver everywhere; PostEx and Trax only to major cities (blueprint §6). */
function servicedBy(major: boolean): Courier[] {
  return major ? ["tcs", "leopards", "mnp", "postex", "trax"] : ["tcs", "leopards", "mnp"];
}

export const CITY_SEEDS: CitySeed[] = ROWS.map(([name, province, zone, flags, aliases = []]) => {
  const isMajor = flags.includes("M");
  return {
    name,
    slug: slugifyCity(name),
    province: P[province],
    zone,
    isRemote: flags.includes("R"),
    isMajor,
    aliases: [...new Set(aliases.map((a) => a.toLowerCase()))],
    servicedBy: servicedBy(isMajor),
  };
});
