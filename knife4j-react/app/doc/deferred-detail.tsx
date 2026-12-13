import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import {
  resolveOperation,
  resolveModel,
  type CatalogEntry,
  type LoadedDocument,
} from "../openapi";
import type { OperationProps } from "./workbench";
const SchemaView = dynamic(() => import("./schema").then((m) => m.SchemaView));

const OperationView = dynamic(() =>
  import("./operation").then((m) => m.OperationView),
);

type DocumentProps = { document: LoadedDocument; revision: number };
function DetailStatus({
  error,
  retry,
}: {
  error: Error | null;
  retry: () => void;
}) {
  const t = useTranslations();
  return error ? (
    <p role="alert">
      {error.message}{" "}
      <Button variant="outline" onClick={retry}>
        {t("retry")}
      </Button>
    </p>
  ) : (
    <p role="status" className="text-muted-foreground">
      {t("loading")}
    </p>
  );
}

export function OperationDetail({
  document,
  revision,
  item,
  ...props
}: DocumentProps & { item: CatalogEntry } & Pick<
    OperationProps,
    "auth" | "setAuth" | "shared"
  >) {
  const query = useQuery({
    queryKey: [
      "operation",
      document.source,
      document.gatewayContext,
      revision,
      item.path,
      item.method,
    ],
    queryFn: () => resolveOperation(document, item),
    staleTime: Infinity,
    structuralSharing: false,
  });
  return query.data ? (
    <OperationView {...props} {...query.data} source={document.source} />
  ) : (
    <DetailStatus error={query.error} retry={query.refetch} />
  );
}

export function ModelDetail({
  document,
  revision,
  name,
}: DocumentProps & { name: string }) {
  const query = useQuery({
    queryKey: ["model", document.source, revision, name],
    queryFn: () => resolveModel(document, name),
    staleTime: Infinity,
    structuralSharing: false,
  });
  return query.data !== undefined ? (
    <SchemaView schema={query.data} />
  ) : (
    <DetailStatus error={query.error} retry={query.refetch} />
  );
}
