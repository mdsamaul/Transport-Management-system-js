'use client'

import Link from 'next/link'
import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { MailCheckIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n'

const schema = z.object({ email: z.email('Enter a valid email address') })

export function ForgotPasswordForm() {
  const t = useT()
  const [sentTo, setSentTo] = useState<string | null>(null)
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '' } })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{t('auth.forgotTitle')}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t('auth.forgotSubtitle')}</p>
      </div>

      {sentTo ? (
        <div className="flex flex-col gap-4">
          <Alert>
            <MailCheckIcon />
            <AlertTitle>{t('auth.resetSent')}</AlertTitle>
            <AlertDescription className="font-mono">{sentTo}</AlertDescription>
          </Alert>
          <Button render={<Link href={`/reset-password?email=${encodeURIComponent(sentTo)}`} />}>{t('auth.openResetPage')}</Button>
        </div>
      ) : (
        <form onSubmit={form.handleSubmit((v) => setSentTo(v.email))} noValidate>
          <FieldGroup>
            <Controller
              control={form.control}
              name="email"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="email">{t('auth.email')}</FieldLabel>
                  <Input id="email" type="email" autoComplete="email" aria-invalid={fieldState.invalid} {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Button type="submit">{t('auth.sendResetLink')}</Button>
          </FieldGroup>
        </form>
      )}

      <Button variant="link" className="self-start px-0" render={<Link href="/login" />}>
        {t('auth.backToSignIn')}
      </Button>
    </div>
  )
}
