const state = {
  idToken: localStorage.getItem("idToken"),
  accessToken: localStorage.getItem("accessToken"),
  refreshToken: localStorage.getItem("refreshToken"),
};

const elements = {
  form: document.querySelector("#login-form"),
  username: document.querySelector("#username"),
  password: document.querySelector("#password"),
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

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  elements.status.textContent = "Login en cours...";

  const response = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: elements.username.value,
      password: elements.password.value,
    }),
  });

  const body = await response.json();
  if (!response.ok) {
    elements.status.textContent = `${body.error}: ${body.message}`;
    return;
  }

  state.idToken = body.IdToken;
  state.accessToken = body.AccessToken;
  state.refreshToken = body.RefreshToken;

  localStorage.setItem("idToken", state.idToken);
  localStorage.setItem("accessToken", state.accessToken);
  localStorage.setItem("refreshToken", state.refreshToken);

  elements.status.textContent = "Login OK. Tokens stockes dans localStorage pour demo.";
  renderTokens();
});

elements.callApi.addEventListener("click", async () => {
  elements.status.textContent = "Appel API protegee...";

  const response = await fetch("/api/me", {
    headers: {
      Authorization: `Bearer ${state.accessToken ?? ""}`,
    },
  });

  const body = await response.json();
  writeJson(elements.apiResponse, body);
  elements.status.textContent = response.ok ? "API autorisee." : "API refusee.";
});

elements.clear.addEventListener("click", () => {
  state.idToken = undefined;
  state.accessToken = undefined;
  state.refreshToken = undefined;
  localStorage.clear();
  renderTokens();
  writeJson(elements.apiResponse, {});
  elements.status.textContent = "Tokens effaces.";
});

loadConfig();
renderTokens();
