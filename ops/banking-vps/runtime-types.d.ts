// Narrow Unix-socket Bun contract used by this package, verified by the real process tests.
// Standard DOM/Node types remain separate from the hosted application's runtime types.
declare const Bun: {
  serve(options: {
    unix: string;
    maxRequestBodySize: number;
    fetch(request: Request): Promise<Response>;
  }): { stop(closeActiveConnections?: boolean): void };
};
