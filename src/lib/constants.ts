export type Opt = { value: string; label: string };
const o = (pairs: [string, string][]): Opt[] => pairs.map(([value, label]) => ({ value, label }));
export const BUSINESS_TYPES = o([['cafe','Café'],['restaurant','Restaurant'],['gym','Gym'],['mart','Mart'],['company','Company'],['startup','Startup'],['other','Other']]);
export const LEAD_STATUSES = o([['new','New'],['contacted','Contacted'],['qualified','Qualified'],['proposal_sent','Proposal sent'],['won','Won'],['lost','Lost'],['customer','Customer']]);
export const SERVICES = o([['website','Website'],['inventory_system','Inventory / stock system'],['billing_pos','Billing / POS'],['custom_software','Custom software'],['maintenance','Maintenance'],['other','Other']]);
export const PROJECT_STATUSES = o([['lead','Lead'],['proposed','Proposed'],['active','Active'],['on_hold','On hold'],['completed','Completed'],['cancelled','Cancelled']]);
export const PRIORITIES = o([['low','Low'],['medium','Medium'],['high','High'],['urgent','Urgent']]);
export const TASK_STATUSES = o([['todo','To do'],['in_progress','In progress'],['blocked','Blocked'],['done','Done']]);
export const MILESTONE_STATUSES = o([['pending','Pending'],['in_progress','In progress'],['done','Done']]);
export const PLAN_KINDS = o([['advance','Advance'],['installment','Installment'],['final','Final payment']]);
export const PAY_METHODS = o([['cash','Cash'],['bank_transfer','Bank transfer'],['cheque','Cheque'],['esewa','eSewa'],['khalti','Khalti'],['fonepay','Fonepay'],['card','Card'],['other','Other']]);
export const STOCK_IN = o([['purchase','Purchase'],['return','Returned'],['adjustment_in','Adjustment (+)'],['initial','Opening stock']]);
export const STOCK_OUT = o([['issued','Issued / given out'],['consumed','Consumed'],['damaged','Damaged'],['lost','Lost'],['adjustment_out','Adjustment (−)']]);
export const ROLES = o([['staff','Staff'],['manager','Manager'],['admin','Owner']]);
export const CURRENCIES = o([['NPR','NPR – Nepalese rupee'],['USD','USD'],['INR','INR'],['EUR','EUR'],['GBP','GBP'],['AUD','AUD']]);
export const label = (opts: Opt[], v: string | null | undefined) => opts.find((x) => x.value === v)?.label ?? (v ?? '—');
export const ALLOWED_MIME: Record<string, string[]> = {
  'application/pdf': ['pdf'], 'image/png': ['png'], 'image/jpeg': ['jpg', 'jpeg'], 'image/webp': ['webp'],
  'text/plain': ['txt'], 'text/csv': ['csv'], 'application/msword': ['doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.ms-excel': ['xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
};
export const MAX_FILE = 10 * 1024 * 1024;
export const PAGE_SIZE = 20;
