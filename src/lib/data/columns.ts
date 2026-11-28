import type { ColumnMap, ColumnRole } from "@/lib/types";

/** Aliases are compared after lower-casing and removing non-alphanumerics. */
const ALIASES: Record<ColumnRole, string[]> = {
  email: ["email", "emailaddress", "mail", "workemail", "contactemail", "customeremail"],
  phone: ["phone", "phonenumber", "mobile", "tel", "telephone", "cell", "contactphone", "mobilenumber"],
  firstName: ["firstname", "first", "givenname", "fname"],
  lastName: ["lastname", "last", "surname", "familyname", "lname"],
  name: ["name", "fullname", "contact", "contactname", "leadname", "person", "customer", "customername", "client", "clientname"],
  company: ["company", "companyname", "organization", "organisation", "account", "accountname", "employer", "business"],
  industry: ["industry", "sector", "vertical"],
  size: ["companysize", "size", "employees", "employeecount", "headcount", "numberofemployees"],
  source: ["leadsource", "source", "channel", "origin", "acquisitionchannel"],
  engagement: ["engagementlevel", "engagement", "activity", "interest", "temperature"],
  website: ["website", "url", "site", "web", "domain", "companywebsite"],
  title: ["jobtitle", "title", "role", "position"],
  country: ["country", "nation", "countryregion"],
  lastActivity: ["lastcontacted", "lastcontact", "lastcontactdate", "lastpurchase", "lastpurchasedate", "lastactivity", "lastactivitydate", "lastseen", "lastorder", "lastorderdate", "lastinteraction", "lastcall", "lastvisit"],
  date: ["date", "orderdate", "invoicedate", "saledate", "transactiondate", "createdat", "created", "createddate", "paymentdate", "duedate", "timestamp", "day", "month"],
  amount: ["amount", "total", "revenue", "sales", "salesamount", "price", "value", "cost", "spend", "subtotal", "grandtotal", "ordertotal", "totalamount", "netamount", "dealvalue", "invoiceamount", "expense", "mrr", "arr"],
  quantity: ["quantity", "qty", "units", "unitssold", "count", "items"],
  product: ["product", "productname", "item", "itemname", "sku", "service", "plan", "offering"],
  region: ["region", "territory", "area", "state", "province", "city", "location", "market", "branch", "store"],
  status: ["status", "orderstatus", "paymentstatus", "stage", "dealstage", "state_", "outcome", "fulfillment"],
  id: ["id", "orderid", "invoiceid", "invoicenumber", "invoiceno", "transactionid", "recordid", "ordernumber", "orderno", "ticketid", "reference", "ref"],
  category: ["category", "type", "segment", "department", "group", "class", "tier"],
};

/** Roles processed first win a column when several roles could claim it. */
const PRIORITY: ColumnRole[] = [
  "email", "phone", "lastActivity", "id", "amount", "quantity", "date", "firstName", "lastName", "name",
  "company", "product", "region", "status", "category", "industry", "size", "source", "engagement",
  "website", "title", "country",
];

export const ROLE_LABELS: Record<ColumnRole, string> = {
  name: "Name", firstName: "First name", lastName: "Last name", email: "Email", phone: "Phone", company: "Company",
  industry: "Industry", size: "Company size", source: "Source", engagement: "Engagement", website: "Website",
  title: "Job title", country: "Country", date: "Date", lastActivity: "Last activity", amount: "Amount / revenue",
  quantity: "Quantity", product: "Product", region: "Region", status: "Status", id: "Record ID", category: "Category",
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Map dataset headers to semantic roles using alias matching (exact first, then contains). */
export function detectColumns(columns: string[]): ColumnMap {
  const map: ColumnMap = {};
  const used = new Set<string>();
  const normalized = columns.map((c) => ({ raw: c, n: norm(c) }));
  for (const pass of ["exact", "contains"] as const) {
    for (const role of PRIORITY) {
      if (map[role]) continue;
      for (const c of normalized) {
        if (used.has(c.raw) || !c.n) continue;
        const hit = ALIASES[role].some((a) => (pass === "exact" ? c.n === a : a.length > 4 && c.n.includes(a)));
        if (hit) {
          map[role] = c.raw;
          used.add(c.raw);
          break;
        }
      }
    }
  }
  return map;
}

export function getCell(row: Record<string, string>, col?: string): string {
  return col ? (row[col] ?? "").toString().trim() : "";
}

/** Best-effort full name for a row. */
export function fullName(row: Record<string, string>, map: ColumnMap): string {
  const n = getCell(row, map.name);
  if (n) return n;
  return [getCell(row, map.firstName), getCell(row, map.lastName)].filter(Boolean).join(" ");
}
