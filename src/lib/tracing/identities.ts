/**
 * Synthetic identity resource data for sandbox provider responses.
 *
 * ⚠️ 100% fictional dataset — street/city/zip combinations are generated,
 * phone numbers use the reserved 555-01XX range, and emails use example.com.
 * This exists so the whole pipeline can run safely with zero external data.
 */

export const STATES: ReadonlyArray<{ abbr: string; name: string; cities: string[]; zips: [string, string] }> = [
  { abbr: "TX", name: "Texas", cities: ["Austin", "Dallas", "Houston", "San Antonio", "Fort Worth", "Plano"], zips: ["73301", "79936"] },
  { abbr: "CA", name: "California", cities: ["Los Angeles", "San Diego", "San Jose", "Fresno", "Sacramento", "Long Beach"], zips: ["90001", "96162"] },
  { abbr: "FL", name: "Florida", cities: ["Miami", "Orlando", "Tampa", "Jacksonville", "Fort Lauderdale"], zips: ["32004", "34997"] },
  { abbr: "NY", name: "New York", cities: ["New York", "Buffalo", "Rochester", "Albany", "Syracuse"], zips: ["10001", "14975"] },
  { abbr: "IL", name: "Illinois", cities: ["Chicago", "Springfield", "Naperville", "Peoria", "Rockford"], zips: ["60007", "62999"] },
  { abbr: "GA", name: "Georgia", cities: ["Atlanta", "Savannah", "Augusta", "Macon", "Columbus"], zips: ["30002", "31999"] },
  { abbr: "OH", name: "Ohio", cities: ["Columbus", "Cleveland", "Cincinnati", "Toledo", "Akron"], zips: ["43004", "45999"] },
  { abbr: "AZ", name: "Arizona", cities: ["Phoenix", "Tucson", "Mesa", "Chandler", "Scottsdale"], zips: ["85001", "86556"] },
  { abbr: "WA", name: "Washington", cities: ["Seattle", "Spokane", "Tacoma", "Vancouver", "Bellevue"], zips: ["98001", "99403"] },
  { abbr: "NC", name: "North Carolina", cities: ["Charlotte", "Raleigh", "Greensboro", "Durham", "Winston-Salem"], zips: ["27006", "28909"] },
  { abbr: "CO", name: "Colorado", cities: ["Denver", "Aurora", "Colorado Springs", "Boulder", "Fort Collins"], zips: ["80001", "81658"] },
  { abbr: "TN", name: "Tennessee", cities: ["Nashville", "Memphis", "Knoxville", "Chattanooga"], zips: ["37010", "38589"] },
];

export const STREET_NAMES: readonly string[] = [
  "Maple", "Oak", "Cedar", "Pine", "Elm", "Washington", "Lake", "Hill",
  "Sunset", "Ridge", "Park", "River", "Highland", "Madison", "Jackson",
  "Lincoln", "Jefferson", "Franklin", "Willow", "Birch", "Magnolia",
  "Dogwood", "Hickory", "Walnut", "Chestnut", "Spruce", "Aspen", "Cypress",
];

export const STREET_SUFFIXES: readonly string[] = [
  "St", "Ave", "Blvd", "Dr", "Ln", "Rd", "Ct", "Way", "Ter", "Pl",
];

export const EMAIL_DOMAINS: readonly string[] = [
  "example.com", "mail.example.com", "inbox.example.org",
];

export const RELATIONSHIP_TYPES: readonly string[] = [
  "spouse", "parent", "sibling", "child", "relative", "neighbor", "employer", "landlord",
];

export const RELATIVE_SURNAMES: readonly string[] = [
  "Anderson", "Brown", "Carter", "Diaz", "Evans", "Foster", "Garcia",
  "Hayes", "Ingram", "Jennings", "Keller", "Lawson", "Mitchell", "Nguyen",
  "Owens", "Patterson", "Quinn", "Ramirez", "Sanders", "Turner", "Vaughn",
  "Whitaker", "Young", "Zimmerman",
];

export const EMPLOYERS: ReadonlyArray<{ name: string; industry: string }> = [
  { name: "Lone Star Logistics", industry: "Transportation" },
  { name: "BlueRiver Healthcare", industry: "Healthcare" },
  { name: "Summit Retail Group", industry: "Retail" },
  { name: "Crescent Foods Co", industry: "Food Service" },
  { name: "Pioneer Construction", industry: "Construction" },
  { name: "Harmony Public Schools", industry: "Education" },
  { name: "NextWave Telecom", industry: "Telecom" },
  { name: "SilverOak Bank", industry: "Finance" },
  { name: "GreenField Energy", industry: "Utilities" },
  { name: "BrightPath Insurance", industry: "Insurance" },
];

export const POSITIONS: readonly string[] = [
  "Operations Manager", "Field Technician", "Sales Associate", "Driver",
  "Registered Nurse", "Warehouse Associate", "Customer Service Rep",
  "Project Foreman", "Teacher", "Account Executive", "Analyst", "Supervisor",
];

export const INCOME_BANDS: readonly string[] = [
  "25k-40k", "40k-65k", "65k-95k", "95k-140k",
];

export const COURTS: readonly string[] = [
  "County Civil Court", "District Court", "Superior Court", "Justice of the Peace Pct. 3",
];

export const DEED_TYPES: readonly string[] = [
  "Warranty Deed", "Quitclaim Deed", "Special Warranty Deed", "Trust Deed",
];

export const OWNERSHIP_TYPES: readonly string[] = [
  "Sole Ownership", "Joint Tenancy", "Tenancy in Common", "Living Trust",
];

export const OCCUPANCY: readonly string[] = [
  "owner_occupied", "tenant_occupied", "vacant", "partially_occupied",
];

/** Valid NANP-ish area codes by state abbr (subset, all valid in service). */
export const AREA_CODES: Record<string, string[]> = {
  TX: ["512", "214", "713", "210", "817", "469"],
  CA: ["213", "858", "408", "559", "916", "562"],
  FL: ["305", "407", "813", "904", "954"],
  NY: ["212", "716", "585", "518", "315"],
  IL: ["312", "217", "630", "309", "815"],
  GA: ["404", "912", "706", "478", "770"],
  OH: ["614", "216", "513", "419", "330"],
  AZ: ["602", "520", "480", "623", "928"],
  WA: ["206", "509", "253", "360", "425"],
  NC: ["704", "919", "336", "252", "828"],
  CO: ["303", "720", "719", "970", "985"],
  TN: ["615", "901", "865", "423", "731"],
};
