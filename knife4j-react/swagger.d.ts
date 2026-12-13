declare module "swagger-client/dist/swagger-client.browser.min.js" {
  const client: {
    serializeRes(
      response: Response,
      url: string,
      options: { loadSpec: true },
    ): Promise<{ body?: unknown }>;
    resolve(options: {
      pathDiscriminator?: string[];
      skipNormalization?: boolean;
      spec: unknown;
      url: string;
    }): Promise<{ spec: unknown; errors?: Error[] }>;
    buildRequest(
      options: Record<string, unknown>,
    ): RequestInit & { url: string };
  };
  export default client;
}
