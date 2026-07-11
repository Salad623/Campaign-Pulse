import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const app = document.querySelector("#app");
const bottomNav = document.querySelector("#bottomNav");
const completeDialog = document.querySelector("#completeDialog");
const completeForm = document.querySelector("#completeForm");
const installButton = document.querySelector("#installButton");
const modeBadge = document.querySelector("#modeBadge");

const state = {
  supabase: null,
  cloud: false,
  userId: null,
  profile: null,
  campaign: null,
  participants: [],
  completions: [],
  view: "home",
};

const storage = {
  get(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
  remove(key) { localStorage.removeItem(key); },
};

const esc = (value = "") => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const todayKey = () => new Date().toISOString().slice(0, 10);
const formatDate = (date) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(date));
const initials = (name = "You") => name.split(/\s+/).map(x => x[0]).join("").slice(0, 2).toUpperCase();

function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2300);
}

function localProfile() {
  let profile = storage.get("cp_profile");
  if (!profile) {
    profile = { id: uid(), name: "Guest participant", created_at: new Date().toISOString() };
    storage.set("cp_profile", profile);
  }
  return profile;
}

async function initBackend() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    state.profile = localProfile();
    state.userId = state.profile.id;
    modeBadge.textContent = "Local";
    return;
  }

  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    state.supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    let { data: { session } } = await state.supabase.auth.getSession();
    if (!session) {
      const result = await state.supabase.auth.signInAnonymously();
      if (result.error) throw result.error;
      session = result.data.session;
    }
    state.userId = session.user.id;
    state.cloud = true;
    modeBadge.textContent = "Live";
    const savedName = storage.get("cp_display_name", "Guest participant");
    state.profile = { id: state.userId, name: savedName };
  } catch (error) {
    console.error(error);
    state.profile = localProfile();
    state.userId = state.profile.id;
    state.cloud = false;
    modeBadge.textContent = "Local";
    toast("Cloud setup failed. Running locally.");
  }
}

function decodeCampaignPayload() {
  const params = new URLSearchParams(location.search);
  const raw = params.get("campaign");
  if (!raw) return null;
  try {
    const json = decodeURIComponent(escape(atob(raw.replaceAll("-", "+").replaceAll("_", "/"))));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function encodeCampaignPayload(campaign) {
  const compact = {
    id: campaign.id,
    title: campaign.title,
    purpose: campaign.purpose,
    mission: campaign.mission,
    target: campaign.target,
    impact_unit: campaign.impact_unit,
    emoji: campaign.emoji,
    created_at: campaign.created_at,
  };
  return btoa(unescape(encodeURIComponent(JSON.stringify(compact))))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function loadCampaign() {
  const params = new URLSearchParams(location.search);
  const cloudId = params.get("c");
  const localPayload = decodeCampaignPayload();
  const savedId = storage.get("cp_current_campaign");

  if (state.cloud && cloudId) {
    const { data, error } = await state.supabase.from("campaigns").select("*").eq("id", cloudId).single();
    if (!error && data) {
      state.campaign = data;
      storage.set("cp_current_campaign", data.id);
      await joinCloudCampaign(data.id);
      await refreshCloudData();
      return true;
    }
  }

  if (localPayload) {
    const campaigns = storage.get("cp_campaigns", {});
    campaigns[localPayload.id] = campaigns[localPayload.id] || localPayload;
    storage.set("cp_campaigns", campaigns);
    storage.set("cp_current_campaign", localPayload.id);
    state.campaign = campaigns[localPayload.id];
    joinLocalCampaign(localPayload.id);
    refreshLocalData();
    return true;
  }

  if (savedId) {
    if (state.cloud) {
      const { data } = await state.supabase.from("campaigns").select("*").eq("id", savedId).maybeSingle();
      if (data) {
        state.campaign = data;
        await joinCloudCampaign(data.id);
        await refreshCloudData();
        return true;
      }
    }
    const campaigns = storage.get("cp_campaigns", {});
    if (campaigns[savedId]) {
      state.campaign = campaigns[savedId];
      refreshLocalData();
      return true;
    }
  }
  return false;
}

function joinLocalCampaign(campaignId) {
  const participants = storage.get("cp_participants", []);
  if (!participants.some(p => p.campaign_id === campaignId && p.user_id === state.userId)) {
    participants.push({
      id: uid(),
      campaign_id: campaignId,
      user_id: state.userId,
      display_name: state.profile.name,
      joined_at: new Date().toISOString(),
    });
    storage.set("cp_participants", participants);
  }
}

async function joinCloudCampaign(campaignId) {
  const { data: existing } = await state.supabase
    .from("participants")
    .select("id")
    .eq("campaign_id", campaignId)
    .eq("user_id", state.userId)
    .maybeSingle();

  if (!existing) {
    await state.supabase.from("participants").insert({
      campaign_id: campaignId,
      user_id: state.userId,
      display_name: state.profile.name,
    });
  }
}

function refreshLocalData() {
  const allParticipants = storage.get("cp_participants", []);
  const allCompletions = storage.get("cp_completions", []);
  state.participants = allParticipants.filter(p => p.campaign_id === state.campaign.id);
  state.completions = allCompletions
    .filter(c => c.campaign_id === state.campaign.id)
    .sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
}

async function refreshCloudData() {
  const [p, c] = await Promise.all([
    state.supabase.from("participants").select("*").eq("campaign_id", state.campaign.id).order("joined_at"),
    state.supabase.from("completions").select("*").eq("campaign_id", state.campaign.id).order("created_at", { ascending: false }),
  ]);
  state.participants = p.data || [];
  state.completions = c.data || [];
}

function totalImpact() {
  return state.completions.reduce((sum, item) => sum + Number(item.impact_amount || 0), 0);
}

function myCompletions() {
  return state.completions.filter(c => c.user_id === state.userId);
}

function completedToday() {
  return myCompletions().some(c => c.day_key === todayKey());
}

function calculateStreak() {
  const days = [...new Set(myCompletions().map(c => c.day_key))].sort().reverse();
  let streak = 0;
  let cursor = new Date();
  cursor.setHours(0,0,0,0);

  for (const day of days) {
    const value = new Date(`${day}T00:00:00`);
    const diff = Math.round((cursor - value) / 86400000);
    if (diff === 0 || (streak === 0 && diff === 1)) {
      streak++;
      cursor = value;
    } else if (diff === 1) {
      streak++;
      cursor = value;
    } else {
      break;
    }
  }
  return streak;
}

function showHome() {
  state.view = "home";
  bottomNav.hidden = true;
  app.innerHTML = `
    <section class="page">
      <div class="hero">
        <div class="hero-panel">
          <p class="eyebrow">Campaign participation made simple</p>
          <h1>One campaign. One mission. One visible result.</h1>
          <p>Create a campaign, give everyone one clear action for the day, and let every completed mission move the shared target.</p>
          <div class="actions">
            <button class="primary-button" id="createCampaign">Start a campaign</button>
            <button class="ghost-button" id="openCurrent" ${state.campaign ? "" : "hidden"}>Open current</button>
          </div>
        </div>

        <div class="hero-card" aria-hidden="true">
          <div class="mini-phone">
            <span class="eyebrow">Today</span>
            <p class="today">One mission for everyone</p>
            <h3>Invite one person and explain why this campaign matters.</h3>
            <div class="mini-progress"><span></span></div>
            <small>68% of the group goal reached</small>
          </div>
        </div>
      </div>

      <div class="value-grid">
        <article class="card"><span>01</span><h3>Clear task</h3><p>Participants see only the most important action instead of a complicated task board.</p></article>
        <article class="card"><span>02</span><h3>Visible proof</h3><p>Each completed mission includes a short reflection so effort becomes real and visible.</p></article>
        <article class="card"><span>03</span><h3>Shared progress</h3><p>Every contribution moves one campaign target and shows people that their action matters.</p></article>
      </div>
    </section>`;

  document.querySelector("#createCampaign").onclick = showCreateForm;
  document.querySelector("#openCurrent")?.addEventListener("click", () => showCampaign("campaign"));
}

function showCreateForm() {
  bottomNav.hidden = true;
  app.innerHTML = `
    <section class="page form-card">
      <p class="eyebrow">Start free</p>
      <h1>Create one focused campaign</h1>
      <p>The best campaign is easy to explain and easy to act on today.</p>
      <form id="campaignForm" class="form-grid">
        <label class="full">Campaign name
          <input name="title" maxlength="55" placeholder="Clean Streets Weekend" required />
        </label>
        <label class="full">Why it matters
          <textarea name="purpose" maxlength="220" placeholder="We want every street in our barangay to feel cared for and safe." required></textarea>
        </label>
        <label class="full">The one daily mission
          <textarea name="mission" maxlength="160" placeholder="Collect one bag of litter and invite one neighbor to join." required></textarea>
        </label>
        <label>Your name
          <input name="displayName" maxlength="40" value="${esc(state.profile?.name === "Guest participant" ? "" : state.profile?.name || "")}" placeholder="Salha" required />
        </label>
        <label>Campaign emoji
          <input name="emoji" maxlength="4" value="🚀" required />
        </label>
        <label>Impact target
          <input name="target" type="number" min="5" max="1000000" value="100" required />
        </label>
        <label>Impact unit
          <input name="impactUnit" maxlength="24" value="actions" placeholder="actions, trees, calls" required />
        </label>
        <div class="actions full">
          <button class="primary-button" type="submit">Launch campaign</button>
          <button class="ghost-button" type="button" id="cancelCreate">Cancel</button>
        </div>
      </form>
    </section>`;

  document.querySelector("#cancelCreate").onclick = showHome;
  document.querySelector("#campaignForm").onsubmit = createCampaign;
}

async function createCampaign(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const displayName = form.get("displayName").trim();
  state.profile.name = displayName;
  storage.set("cp_display_name", displayName);
  if (!state.cloud) {
    state.profile.name = displayName;
    storage.set("cp_profile", state.profile);
  }

  const campaign = {
    id: uid(),
    owner_id: state.userId,
    title: form.get("title").trim(),
    purpose: form.get("purpose").trim(),
    mission: form.get("mission").trim(),
    emoji: form.get("emoji").trim() || "🚀",
    target: Number(form.get("target")),
    impact_unit: form.get("impactUnit").trim(),
    created_at: new Date().toISOString(),
  };

  if (state.cloud) {
    const { data, error } = await state.supabase.from("campaigns").insert(campaign).select().single();
    if (error) {
      toast(error.message);
      return;
    }
    state.campaign = data;
    await joinCloudCampaign(data.id);
    await refreshCloudData();
    history.replaceState({}, "", `${location.pathname}?c=${data.id}`);
  } else {
    const campaigns = storage.get("cp_campaigns", {});
    campaigns[campaign.id] = campaign;
    storage.set("cp_campaigns", campaigns);
    storage.set("cp_current_campaign", campaign.id);
    state.campaign = campaign;
    joinLocalCampaign(campaign.id);
    refreshLocalData();
    const payload = encodeCampaignPayload(campaign);
    history.replaceState({}, "", `${location.pathname}?campaign=${payload}`);
  }

  toast("Campaign launched");
  showCampaign("campaign");
}

function setNav(view) {
  bottomNav.hidden = false;
  bottomNav.querySelectorAll("button").forEach(btn => btn.classList.toggle("active", btn.dataset.view === view));
}

function showCampaign(view = "campaign") {
  if (!state.campaign) return showHome();
  state.view = view;
  setNav(view);

  if (view === "impact") return showImpact();
  if (view === "profile") return showProfile();

  const impact = totalImpact();
  const percentage = Math.min(100, Math.round((impact / state.campaign.target) * 100));
  const done = completedToday();

  app.innerHTML = `
    <section class="page campaign-page">
      <article class="campaign-header">
        <div class="campaign-topline">
          <div>
            <p class="eyebrow">Active campaign</p>
            <h1 class="campaign-title">${esc(state.campaign.title)}</h1>
            <p class="campaign-purpose">${esc(state.campaign.purpose)}</p>
          </div>
          <div class="emoji-badge">${esc(state.campaign.emoji)}</div>
        </div>
        <div class="progress-wrap">
          <div class="progress-meta">
            <span>${impact.toLocaleString()} ${esc(state.campaign.impact_unit)}</span>
            <span>${percentage}% of ${Number(state.campaign.target).toLocaleString()}</span>
          </div>
          <div class="progress"><span style="width:${percentage}%"></span></div>
        </div>
      </article>

      <div class="dashboard-grid">
        <article class="mission-card">
          <p class="eyebrow">Today’s one mission</p>
          <h2>${esc(state.campaign.mission)}</h2>
          <p>Complete it, add a short proof, and move the shared total forward.</p>
          <button class="primary-button ${done ? "done-button" : ""}" id="completeMission" ${done ? "disabled" : ""}>
            ${done ? "✓ Completed today" : "I completed this"}
          </button>
        </article>
        <aside class="side-stack">
          <article class="stat-card">
            <span class="stat-label">Participants</span>
            <strong class="stat-value">${state.participants.length}</strong>
            <span class="stat-sub">Building momentum together</span>
          </article>
          <article class="stat-card">
            <span class="stat-label">Your current streak</span>
            <strong class="stat-value">${calculateStreak()} day${calculateStreak() === 1 ? "" : "s"}</strong>
            <span class="stat-sub">${done ? "Today is secured" : "Complete today to continue"}</span>
          </article>
          <button class="secondary-button" id="shareCampaign">Share invite link</button>
        </aside>
      </div>

      <div class="section-header">
        <div><h2>Recent momentum</h2><p>Visible effort keeps participation human.</p></div>
      </div>
      ${renderFeed(state.completions.slice(0, 5))}
    </section>`;

  if (!done) {
    document.querySelector("#completeMission").onclick = () => {
      document.querySelector("#dialogMission").textContent = state.campaign.mission;
      completeDialog.showModal();
    };
  }
  document.querySelector("#shareCampaign").onclick = shareCampaign;
}

function renderFeed(items) {
  if (!items.length) return `<div class="empty-state">No completed missions yet. Be the first person to create momentum.</div>`;
  return `<div class="feed">${items.map(item => `
    <article class="feed-card">
      <div class="avatar">${esc(initials(item.display_name))}</div>
      <div>
        <strong>${esc(item.display_name)}</strong>
        <p>${esc(item.proof_note)} · ${formatDate(item.created_at)}</p>
      </div>
      <span class="impact-pill">+${Number(item.impact_amount)} ${esc(state.campaign.impact_unit)}</span>
    </article>`).join("")}</div>`;
}

async function submitCompletion(event) {
  event.preventDefault();
  if (completedToday()) {
    toast("You already completed today’s mission");
    completeDialog.close();
    return;
  }

  const proof = document.querySelector("#proofNote").value.trim();
  const amount = Number(document.querySelector("#impactAmount").value);
  if (!proof || !amount || amount < 1) return;

  const completion = {
    id: uid(),
    campaign_id: state.campaign.id,
    user_id: state.userId,
    display_name: state.profile.name,
    proof_note: proof,
    impact_amount: amount,
    day_key: todayKey(),
    created_at: new Date().toISOString(),
  };

  if (state.cloud) {
    const { error } = await state.supabase.from("completions").insert(completion);
    if (error) {
      toast(error.message.includes("duplicate") ? "Already completed today" : error.message);
      return;
    }
    await refreshCloudData();
  } else {
    const all = storage.get("cp_completions", []);
    all.push(completion);
    storage.set("cp_completions", all);
    refreshLocalData();
  }

  completeForm.reset();
  document.querySelector("#impactAmount").value = 1;
  completeDialog.close();
  toast("Your impact was counted");
  showCampaign("campaign");
}

function showImpact() {
  setNav("impact");
  const ranked = Object.values(state.completions.reduce((acc, item) => {
    const key = item.user_id;
    acc[key] ||= { name: item.display_name, total: 0, count: 0 };
    acc[key].total += Number(item.impact_amount);
    acc[key].count++;
    return acc;
  }, {})).sort((a,b) => b.total - a.total);

  app.innerHTML = `
    <section class="page campaign-page">
      <div class="section-header">
        <div><p class="eyebrow">Shared results</p><h2>Campaign impact</h2><p>Recognition without making the campaign feel like a competition.</p></div>
      </div>
      <div class="value-grid">
        <article class="stat-card"><span class="stat-label">Total impact</span><strong class="stat-value">${totalImpact().toLocaleString()}</strong><span class="stat-sub">${esc(state.campaign.impact_unit)}</span></article>
        <article class="stat-card"><span class="stat-label">Completed missions</span><strong class="stat-value">${state.completions.length}</strong><span class="stat-sub">Proof-backed actions</span></article>
        <article class="stat-card"><span class="stat-label">People involved</span><strong class="stat-value">${state.participants.length}</strong><span class="stat-sub">Every person matters</span></article>
      </div>
      <div class="section-header"><div><h2>Contributor board</h2><p>Celebrating consistency and contribution.</p></div></div>
      ${ranked.length ? `<div class="feed">${ranked.map((item, index) => `
        <article class="feed-card">
          <div class="avatar">${index + 1}</div>
          <div><strong>${esc(item.name)}</strong><p>${item.count} completed mission${item.count === 1 ? "" : "s"}</p></div>
          <span class="impact-pill">${item.total} ${esc(state.campaign.impact_unit)}</span>
        </article>`).join("")}</div>` : `<div class="empty-state">The contributor board appears after the first completed mission.</div>`}
      <div class="section-header"><div><h2>All activity</h2></div></div>
      ${renderFeed(state.completions)}
    </section>`;
}

function showProfile() {
  setNav("profile");
  const mine = myCompletions();
  const myImpact = mine.reduce((sum, c) => sum + Number(c.impact_amount), 0);
  app.innerHTML = `
    <section class="page">
      <article class="profile-card">
        <div class="avatar big-avatar">${esc(initials(state.profile.name))}</div>
        <p class="eyebrow" style="margin-top:18px">Participant profile</p>
        <h2>${esc(state.profile.name)}</h2>
        <p class="campaign-purpose">Your profile keeps the experience simple: identity, consistency, and the impact you contributed.</p>
        <div class="profile-stats">
          <div><strong>${mine.length}</strong><span>Missions</span></div>
          <div><strong>${myImpact}</strong><span>${esc(state.campaign.impact_unit)}</span></div>
          <div><strong>${calculateStreak()}</strong><span>Day streak</span></div>
        </div>
        <form id="profileForm">
          <label>Display name
            <input id="profileName" maxlength="40" value="${esc(state.profile.name)}" required />
          </label>
          <div class="actions">
            <button class="primary-button" type="submit">Save name</button>
            <button class="ghost-button" type="button" id="shareFromProfile">Share campaign</button>
            <button class="danger-button" type="button" id="leaveCampaign">Leave campaign</button>
          </div>
        </form>
        ${state.cloud ? "" : `<p class="inline-note" style="margin-top:20px"><strong>Local demo mode:</strong> The app is fully usable on this browser. Add the free Supabase configuration to synchronize participants and impact across devices.</p>`}
      </article>
    </section>`;

  document.querySelector("#profileForm").onsubmit = saveProfile;
  document.querySelector("#shareFromProfile").onclick = shareCampaign;
  document.querySelector("#leaveCampaign").onclick = leaveCampaign;
}

async function saveProfile(event) {
  event.preventDefault();
  const name = document.querySelector("#profileName").value.trim();
  if (!name) return;
  state.profile.name = name;
  storage.set("cp_display_name", name);

  if (state.cloud) {
    await state.supabase.from("participants")
      .update({ display_name: name })
      .eq("campaign_id", state.campaign.id)
      .eq("user_id", state.userId);
    await refreshCloudData();
  } else {
    storage.set("cp_profile", state.profile);
    const participants = storage.get("cp_participants", []).map(p =>
      p.user_id === state.userId ? { ...p, display_name: name } : p
    );
    const completions = storage.get("cp_completions", []).map(c =>
      c.user_id === state.userId ? { ...c, display_name: name } : c
    );
    storage.set("cp_participants", participants);
    storage.set("cp_completions", completions);
    refreshLocalData();
  }
  toast("Name updated");
  showProfile();
}

function shareCampaign() {
  let url;
  if (state.cloud) {
    url = `${location.origin}${location.pathname}?c=${state.campaign.id}`;
  } else {
    url = `${location.origin}${location.pathname}?campaign=${encodeCampaignPayload(state.campaign)}`;
  }
  const data = {
    title: state.campaign.title,
    text: `Join "${state.campaign.title}" and complete one meaningful action today.`,
    url,
  };
  if (navigator.share) {
    navigator.share(data).catch(() => {});
  } else {
    navigator.clipboard.writeText(url).then(() => toast("Invite link copied"));
  }
}

function leaveCampaign() {
  storage.remove("cp_current_campaign");
  state.campaign = null;
  state.participants = [];
  state.completions = [];
  history.replaceState({}, "", location.pathname);
  toast("Campaign closed on this device");
  showHome();
}

bottomNav.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-view]");
  if (button) showCampaign(button.dataset.view);
});

document.querySelector("#homeButton").onclick = showHome;
completeForm.addEventListener("submit", submitCompletion);

let deferredInstall;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstall = event;
  installButton.hidden = false;
});
installButton.onclick = async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  installButton.hidden = true;
};

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.error));
}

async function boot() {
  await initBackend();
  const found = await loadCampaign();
  found ? showCampaign("campaign") : showHome();
}

boot();
