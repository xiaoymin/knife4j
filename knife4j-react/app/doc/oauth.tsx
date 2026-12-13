import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

export type CodeFlow = {
  authorizationUrl: string;
  tokenUrl: string;
  scopes?: Record<string, string>;
};
const callbackType = "knife4j-oauth-code";

export function OAuthCallback({ authorize }: { authorize: () => void }) {
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (
      window.opener &&
      params.has("state") &&
      (params.has("code") || params.has("error"))
    ) {
      window.opener.postMessage(
        {
          type: callbackType,
          state: params.get("state"),
          code: params.get("code"),
          error: params.get("error"),
        },
        location.origin,
      );
      authorize();
      window.close();
    }
  }, [authorize]);
  return null;
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function OAuthLogin({
  flow,
  source,
  onToken,
}: {
  flow: CodeFlow;
  source: string;
  onToken: (value: string) => void;
}) {
  const t = useTranslations();
  const [client, setClient] = useState("");
  const [scope, setScope] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function authorize() {
    if (!crypto?.subtle) {
      setStatus(t("secureAuth"));
      return;
    }
    const popup = window.open(
      "about:blank",
      "_blank",
      "popup,width=600,height=740",
    );
    if (!popup) {
      setStatus(t("popup"));
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    const monitor = window.setInterval(() => {
      if (popup.closed) controller.abort();
    }, 500);
    const timeout = window.setTimeout(() => controller.abort(), 300000);
    setBusy(true);
    setStatus("");
    try {
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
      const state = base64url(crypto.getRandomValues(new Uint8Array(24)));
      const challenge = base64url(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(verifier),
          ),
        ),
      );
      const redirect = location.origin + location.pathname;
      const endpoint = new URL(flow.authorizationUrl, source);
      const tokenUrl = new URL(flow.tokenUrl, source);
      for (const url of [endpoint, tokenUrl])
        if (
          url.protocol !== "https:" &&
          !(
            url.protocol === "http:" &&
            ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
          )
        )
          throw new Error(t("secureAuth"));
      for (const [key, value] of Object.entries({
        client_id: client,
        redirect_uri: redirect,
        response_type: "code",
        state,
        scope,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }))
        endpoint.searchParams.set(key, value);
      const code = await new Promise<string>((resolve, reject) => {
        const signal = controller.signal;
        signal.throwIfAborted();
        signal.addEventListener(
          "abort",
          () => reject(new Error(t("cancelled"))),
          { once: true },
        );
        window.addEventListener(
          "message",
          (event) => {
            if (
              event.origin !== location.origin ||
              event.source !== popup ||
              event.data?.type !== callbackType ||
              event.data.state !== state
            )
              return;
            if (event.data.error || !event.data.code)
              reject(new Error(event.data.error || t("cancelled")));
            else resolve(event.data.code);
          },
          { signal },
        );
        popup.location.href = endpoint.href;
      });
      clearInterval(monitor);
      const response = await fetch(tokenUrl, {
        method: "POST",
        signal: controller.signal,
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirect,
          client_id: client,
          code_verifier: verifier,
        }),
      });
      const token = await response.json();
      if (!response.ok || !token.access_token)
        throw new Error(
          token.error_description || token.error || t("tokenError"),
        );
      onToken((token.token_type || "Bearer") + " " + token.access_token);
      setStatus(t("authorized"));
    } catch (error) {
      setStatus(String(error));
    } finally {
      controller.abort();
      clearInterval(monitor);
      clearTimeout(timeout);
      popup.close();
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>OAuth 2.0 · PKCE</summary>
      <label>
        Client ID
        <Input value={client} onChange={(e) => setClient(e.target.value)} />
      </label>
      <label>
        Scope
        <Input
          value={scope}
          placeholder={Object.keys(flow.scopes || {}).join(" ")}
          onChange={(e) => setScope(e.target.value)}
        />
      </label>
      <Button
        type="button"
        disabled={busy || !client.trim()}
        onClick={authorize}
      >
        {t("authorize")}
      </Button>
      {status && <p role="status">{status}</p>}
    </details>
  );
}
