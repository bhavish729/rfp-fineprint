import * as React from 'react'
import { cn } from '@/lib/utils'

// shadcn/ui Card, written by hand: the CLI's card item tried to install a stray "cn" package.
const part = (name: string, base: string) => {
  const C = ({ className, ...props }: React.ComponentProps<'div'>) => <div data-slot={name} className={cn(base, className)} {...props} />
  C.displayName = name
  return C
}
const Card = part('card', 'bg-card text-card-foreground flex flex-col gap-4 rounded-xl border py-5 shadow-sm')
const CardHeader = part('card-header', 'flex flex-col gap-1.5 px-5')
const CardTitle = part('card-title', 'leading-none font-semibold')
const CardDescription = part('card-description', 'text-muted-foreground text-sm')
const CardContent = part('card-content', 'px-5')
const CardFooter = part('card-footer', 'flex items-center px-5')
export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }
