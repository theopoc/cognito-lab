const state = {
  idToken: localStorage.getItem("idToken"),
  accessToken: localStorage.getItem("accessToken"),
  refreshToken: localStorage.getItem("refreshToken"),
};

const elements = {
  signupForm: document.querySelector("#signup-form"),
  signupEmail: document.querySelector("#signup-email"),
  signupPassword: document.querySelector("#signup-password"),
  confirmForm: document.querySelector("#confirm-form"),
  confirmEmail: document.querySelector("#confirm-email"),
  confirmCode: document.querySelector("#confirm-code"),
  loginForm: document.querySelector("#login-form"),
  loginEmail: document.querySelector("#login-email"),
  loginPassword: document.querySelector("#login-password"),
  status: document.querySelector("#status"),
  callApi: document.querySelector("#call-api"),
  clear: document.querySelector("#clear"),
  config: document.querySelector("#config"),
  idToken: document.querySelector("#id-token"),
  accessToken: document.querySelector("#access-token"),
  apiResponse: document.querySelector("#api-response"),
};

function writeJson(element, value) {
  element.textContent = JSON.stringify(value, null, 2);
}

function decodeJwt(token) {
  if (!token) {
    return {};
  }

  const [, payload] = token.split(".");
  const padded = payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), "=");
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const json = atob(base64);
  return JSON.parse(json);
}

function renderTokens() {
  writeJson(elements.idToken, decodeJwt(state.idToken));
  writeJson(elements.accessToken, decodeJwt(state.accessToken));
}

async function loadConfig() {
  const response = await fetch("/api/config");
  writeJson(elements.config, await response.json());
}

function writeStatusFromError(prefix, body) {
  elements.status.textContent = `${prefix}: ${body.error ?? "Error"}${body.message ? `: ${body.message}` : ""}`;
}

elements.signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  elements.status.textContent = "Creating account...";

  const response = await fetch("/api/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: elements.signupEmail.value,
      password: elements.signupPassword.value,
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    writeStatusFromError("Signup failed", body);
    return;
  }

  elements.confirmEmail.value = elements.signupEmail.value;
  elements.loginEmail.value = elements.signupEmail.value;
  elements.loginPassword.value = elements.signupPassword.value;
  elements.status.textContent = "Account created. Confirm with Floci code 123456.";
});

elements.confirmForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  elements.status.textContent = "Confirming account...";

  const response = await fetch("/api/confirm-signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: elements.confirmEmail.value,
      code: elements.confirmCode.value,
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    writeStatusFromError("Confirmation failed", body);
    return;
  }

  elements.loginEmail.value = elements.confirmEmail.value;
  elements.status.textContent = "Account confirmed. Sign in with your email and password.";
});

elements.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  elements.status.textContent = "Signing in...";

  const response = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: elements.loginEmail.value,
      password: elements.loginPassword.value,
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    writeStatusFromError("Signin failed", body);
    return;
  }

  state.idToken = body.IdToken;
  state.accessToken = body.AccessToken;
  state.refreshToken = body.RefreshToken;

  localStorage.setItem("idToken", state.idToken);
  localStorage.setItem("accessToken", state.accessToken);
  localStorage.setItem("refreshToken", state.refreshToken);

  elements.status.textContent = "Signin OK. Tokens stored in localStorage for this demo.";
  renderTokens();
});

elements.callApi.addEventListener("click", async () => {
  elements.status.textContent = "Calling protected API...";

  const response = await fetch("/api/me", {
    headers: {
      Authorization: `Bearer ${state.accessToken ?? ""}`,
    },
  });

  const body = await response.json();
  writeJson(elements.apiResponse, body);
  elements.status.textContent = response.ok ? "API authorized." : "API rejected.";
});

elements.clear.addEventListener("click", () => {
  state.idToken = undefined;
  state.accessToken = undefined;
  state.refreshToken = undefined;
  localStorage.clear();
  renderTokens();
  writeJson(elements.apiResponse, {});
  elements.status.textContent = "Tokens cleared.";
});

loadConfig();
renderTokens();
