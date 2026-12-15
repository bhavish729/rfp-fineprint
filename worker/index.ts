// Cloudflare front door. The app runs unchanged in a container (see Dockerfile); this Worker only forwards.
// The hosted demo is open by the owner's choice: there is no password, so anyone with the address can
// read the briefs, upload, and spend the Claude key through the chat.
import { Container, getContainer } from '@cloudflare/containers'

type Env = { APP: DurableObjectNamespace<AppContainer>; ANTHROPIC_API_KEY?: string; BUILD?: string }

export class AppContainer extends Container<Env> {
  defaultPort = 8787
  // The container's disk is wiped when it sleeps: it wakes with the demo data baked into the image,
  // and anything uploaded since is gone. One hour of quiet keeps a demo session intact.
  sleepAfter = '1h'
  envVars = {
    HOST: '0.0.0.0',
    PORT: '8787',
    OPEN_ACCESS: '1',
    ANTHROPIC_API_KEY: this.env.ANTHROPIC_API_KEY ?? '',
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.ANTHROPIC_API_KEY)
      return new Response('Not ready: the ANTHROPIC_API_KEY secret is not set on this Worker.', { status: 503 })
    // BUILD changes on every deploy, so a deploy starts a container on the new image.
    // A running container keeps the settings it started with (so does its Durable Object: measured, a changed
    // secret still reached the old one). Naming the instance after them gives a fresh container whenever
    // they change; the old one sleeps and is removed after an idle hour.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`open\n${env.ANTHROPIC_API_KEY}\n${env.BUILD ?? ''}`))
    const name = 'app-' + [...new Uint8Array(digest)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('')
    return getContainer(env.APP, name).fetch(request)
  },
}
