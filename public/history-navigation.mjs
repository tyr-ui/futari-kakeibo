// Browser-history snapshots for the single-page ledger screens.
//
// Only navigation coordinates are stored in history.state: which ledger
// (mode), which screen (tab), which entry/fixed-cost form is open, and the
// displayed month. No amounts, store names, or other ledger data go into
// the history entry, and the URL itself never changes, so demo query
// parameters and the receipt-import hash flow keep working as before.

export const navModes=['shared','personal','visible'];
export const navTabs=['home','list','add','review','fixed'];
const returnTabs=['home','list','review','fixed'];
const monthPattern=/^\d{4}-(0[1-9]|1[0-2])$/;

const cleanId=value=>typeof value==='string'&&value!==''&&value.length<=200?value:null;

// Build a validated snapshot from the app's current navigation variables.
// Unknown values fall back to the home screen of the shared ledger so a
// stale or hand-edited state can never strand the user on a blank screen.
export function makeNavState({mode,tab,edit,fixedEdit,month,entryReturn,fixedReturn}={}){
 return {
  kakeiboNav:1,
  mode:navModes.includes(mode)?mode:'shared',
  tab:navTabs.includes(tab)?tab:'home',
  // An open entry only makes sense on the entry screen, and an open
  // fixed-cost form only on the fixed-cost screen.
  edit:tab==='add'?cleanId(edit):null,
  fixedEdit:tab==='fixed'?cleanId(fixedEdit):null,
  month:typeof month==='string'&&monthPattern.test(month)?month:null,
  entryReturn:returnTabs.includes(entryReturn)?entryReturn:'list',
  fixedReturn:['home','review'].includes(fixedReturn)?fixedReturn:'review',
 };
}

// Parse a history.state value back into a snapshot, or null when the entry
// is not one of ours (the page the user came from, a foreign entry, ...).
export function parseNavState(state){
 if(!state||typeof state!=='object'||state.kakeiboNav!==1)return null;
 return makeNavState(state);
}

export function sameNavState(a,b){
 if(!a||!b)return false;
 return a.mode===b.mode&&a.tab===b.tab&&a.edit===b.edit&&
  a.fixedEdit===b.fixedEdit&&a.month===b.month&&
  a.entryReturn===b.entryReturn&&a.fixedReturn===b.fixedReturn;
}
