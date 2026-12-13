import { memo, useState } from "react";
import { DocumentCopyActions, ReferenceHeader } from "./reference-header";
import { useTranslations } from "next-intl";
import { Copy, ReferenceExamples } from "./reference-examples";
import { operationMarkdown } from "./operation-markdown";
import { RequestDocument } from "./request-document";
import { Workbench, type OperationProps } from "./workbench";
export const OperationView = memo(function OperationView(
  props: OperationProps,
) {
  const { entry, spec, source } = props;
  const t = useTranslations();
  const { op, path, method } = entry;
  const statuses = Object.keys(op.responses || {}).filter((key) =>
    /^(?:[1-5](?:[0-9]{2}|XX)|default)$/.test(key),
  );
  const [selectedStatus, setStatus] = useState("");
  const status = statuses.includes(selectedStatus)
    ? selectedStatus
    : (statuses.find((key) => key.startsWith("2")) ?? statuses[0] ?? "");
  const [preferredMedia, setPreferredMedia] = useState("");
  const media = Object.keys(op.responses?.[status]?.content || {});
  const responseMedia = media.includes(preferredMedia)
    ? preferredMedia
    : media[0];
  const [debug, setDebug] = useState(false);
  const [opened, setOpened] = useState(false);
  const [requestMethod, setRequestMethod] = useState(method.toUpperCase());
  const servers = op.servers ||
    spec.paths[path].servers ||
    spec.servers || [{ url: "/" }];
  const [server, setServer] = useState(servers[0]?.url || "/");
  const address = server.replace(/\/$/, "") + path;
  const requestAddress = /^https?:/.test(address)
    ? address
    : new URL(address, source).href
        .replaceAll("%7B", "{")
        .replaceAll("%7D", "}");

  return (
    <article className={debug ? "debug-detail" : "reference-detail"}>
      <ReferenceHeader
        group={spec.info.title}
        category={op.tags?.join(" / ") || t("other")}
        title={op.summary || op.operationId || path}
        description={op.description}
        debug={debug}
        onDebugChange={(next) => {
          if (next) setOpened(true);
          setDebug(next);
        }}
        actions={
          <DocumentCopyActions
            markdown={() => operationMarkdown(entry, spec, source, server, t)}
          />
        }
      >
        <div className="route">
          <span className={"method " + method}>{method}</span>
          <code className="break-all">{path}</code>
          <span className="api-version">{spec.info.version}</span>
          <Copy text={requestAddress} label={t("copyAddress")} />
        </div>
      </ReferenceHeader>
      {opened && (
        <div hidden={!debug}>
          <Workbench
            {...props}
            servers={servers}
            server={server}
            setServer={setServer}
            requestMethod={requestMethod}
            setRequestMethod={setRequestMethod}
          />
        </div>
      )}
      {!debug && (
        <>
          <RequestDocument
            entry={entry}
            spec={spec}
            statuses={statuses}
            status={status}
            onStatusChange={setStatus}
            media={responseMedia}
            onMediaChange={setPreferredMedia}
          />
          <ReferenceExamples
            status={status}
            responseMedia={responseMedia}
            entry={entry}
            spec={spec}
            source={source}
            server={server}
          />
        </>
      )}
    </article>
  );
});
