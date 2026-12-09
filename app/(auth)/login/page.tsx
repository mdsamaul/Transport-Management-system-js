import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { AuthLayout } from '@/components/auth/auth-layout'
import { LoginForm } from '@/components/auth/login-form'

export const metadata: Metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <AuthLayout
      footer={
        <>
          <span>Demo authentication · data stays in this browser</span>
          <Link href="/portal/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Customer Portal
          </Link>
        </>
      }
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthLayout>
  )
}
