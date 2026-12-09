'use client'

import Link from 'next/link'
import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { CheckCircle2Icon } from 'lucide-react'
import { PasswordInput } from '@/components/forms/password-input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { useT } from '@/lib/i18n'

const schema = z
  .object({
    password: z
      .string()
      .min(8, 'At least 8 characters')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/\d/, 'Include a number'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

export function ResetPasswordForm() {
  const t = useT()
  const [done, setDone] = useState(false)
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' } })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{t('auth.resetTitle')}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t('auth.resetSubtitle')}</p>
      </div>

      {done ? (
        <div className="flex flex-col gap-4">
          <Alert>
            <CheckCircle2Icon />
            <AlertDescription>{t('auth.passwordUpdated')}</AlertDescription>
          </Alert>
          <Button render={<Link href="/login" />}>{t('auth.backToSignIn')}</Button>
        </div>
      ) : (
        <form onSubmit={form.handleSubmit(() => setDone(true))} noValidate>
          <FieldGroup>
            <Controller
              control={form.control}
              name="password"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="password">{t('auth.newPassword')}</FieldLabel>
                  <PasswordInput id="password" autoComplete="new-password" aria-invalid={fieldState.invalid} {...field} />
                  <FieldDescription>{t('auth.passwordRules')}</FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="confirm"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="confirm">{t('auth.confirmPassword')}</FieldLabel>
                  <PasswordInput id="confirm" autoComplete="new-password" aria-invalid={fieldState.invalid} {...field} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Button type="submit">{t('auth.updatePassword')}</Button>
          </FieldGroup>
        </form>
      )}
    </div>
  )
}
