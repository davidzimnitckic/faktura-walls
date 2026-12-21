import { serveMail } from './relay.ts'

Deno.serve((request: Request) =>
  serveMail(request, {
    secret: Deno.env.get('EMAIL_EDGE_TOKEN'),
    key: Deno.env.get('EMAIL_PROVIDER_API_KEY'),
    sender: Deno.env.get('EMAIL_FROM'),
  }),
)
