// Lets the repo's TypeScript check this folder without Deno installed. Deno ignores this file.
declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (req: Request) => Response | Promise<Response>): void
}
