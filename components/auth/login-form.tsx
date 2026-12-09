'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { AlertCircleIcon } from 'lucide-react'
import { PasswordInput } from '@/components/forms/password-input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useHydrated } from '@/hooks/use-hydrated'
import { useSession } from '@/lib/auth/session'
import { DEMO_PASSWORD } from '@/lib/data/seed'
import { useDb } from '@/lib/data/store'
import { useT } from '@/lib/i18n'

const schema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean(),
})
type Values = z.infer<typeof schema>

export function LoginForm() {
  const t = useT()
  const router = useRouter()
  const params = useSearchParams()
  const hydrated = useHydrated()
  const login = useSession((s) => s.login)
  const userId = useSession((s) => s.userId)
  const users = useDb((s) => s.data.users)
  const roles = useDb((s) => s.data.roles)
  const [error, setError] = useState<string | null>(null)

  const next = params.get('next')
  const destination = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard'

  useEffect(() => {
    if (hydrated && userId) router.replace(destination)
  }, [hydrated, userId, router, destination])

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', remember: true },
  })

  const onSubmit = form.handleSubmit((values) => {
    setError(null)
    const result = login(values.email, values.password)
    if (!result.ok) {
      setError(
        result.reason === 'inactive'
          ? t('auth.inactiveAccount')
          : result.reason === 'locked'
            ? t('auth.loginLocked')
            : t('auth.invalidCredentials'),
      )
      return
    }
    router.replace(destination)
  })

  const fillDemo = (email: string) => {
    form.setValue('email', email, { shouldValidate: true })
    form.setValue('password', DEMO_PASSWORD, { shouldValidate: true })
    setError(null)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{t('auth.signInTitle')}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t('auth.signInSubtitle')}</p>
      </div>

      <form onSubmit={onSubmit} noValidate>
        <FieldGroup>
          {error && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Controller
            control={form.control}
            name="email"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="email">{t('auth.email')}</FieldLabel>
                <Input id="email" type="email" autoComplete="username" aria-invalid={fieldState.invalid} {...field} />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor="password">{t('auth.password')}</FieldLabel>
                  <Link href="/forgot-password" className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                    {t('auth.forgotPassword')}
                  </Link>
                </div>
                <PasswordInput id="password" autoComplete="current-password" aria-invalid={fieldState.invalid} {...field} />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="remember"
            render={({ field }) => (
              <Field orientation="horizontal">
                <Checkbox id="remember" checked={field.value} onCheckedChange={(v) => field.onChange(Boolean(v))} />
                <FieldLabel htmlFor="remember" className="font-normal">
                  {t('auth.rememberMe')}
                </FieldLabel>
              </Field>
            )}
          />
          <Button type="submit" disabled={form.formState.isSubmitting || !hydrated}>
            {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
            {t('auth.signIn')}
          </Button>
        </FieldGroup>
      </form>

      <FieldSeparator>{t('auth.demoAccounts')}</FieldSeparator>

      <div className="flex flex-col gap-2">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('auth.demoAccountsHint')} <code className="rounded bg-muted px-1 py-0.5 font-mono text-foreground">{DEMO_PASSWORD}</code>
        </p>
        <ul className="flex flex-col gap-1.5">
          {users.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => fillDemo(u.email)}
                className="flex w-full items-center justify-between gap-3 rounded-md border bg-card px-3 py-2 text-left transition-colors outline-none hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{roles.find((r) => r.id === u.roleId)?.name}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">{u.email}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{u.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
