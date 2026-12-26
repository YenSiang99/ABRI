// What a member wrote when something stopped them sending it, so the work
// isn't lost while they get verified or change plan. Kept on this device
// only, per business, and cleared once it's sent.
const keyFor = (businessId, name) => `abri.draft.${businessId}.${name}`;

function readDraft(businessId, name) {
  try {
    return JSON.parse(localStorage.getItem(keyFor(businessId, name)));
  } catch {
    return null;
  }
}

// True when it was kept: storage can be full or switched off, and the member
// is only told it was saved if it was.
function saveDraft(businessId, name, value) {
  try {
    localStorage.setItem(keyFor(businessId, name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function clearDraft(businessId, name) {
  try {
    localStorage.removeItem(keyFor(businessId, name));
  } catch {
    // Nothing was stored if storage is off.
  }
}

export { readDraft, saveDraft, clearDraft };
