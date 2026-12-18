'use client'

import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionState } from 'react'
import { SignIn } from './actions'

export function SignInForm() {
  const [state, formAction, isPending] = useActionState(
    async (
      prevState: { success: boolean; message: string | null },
      formData: FormData
    ) => {
      const result = await SignIn(formData)
      if (result && !result.success) {
        return result
      }
      return { success: true, message: null }
    },
    { success: false, message: null }
  )

  return (
    <div className="relative bg-background flex min-h-dvh w-full items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="font-display text-primary text-3xl sm:text-4xl font-bold tracking-tight">
            Master Admin
          </h1>
          <p className="text-on-surface-variant mt-2 text-sm">
            Sistema Integrado de Gestão Médica e Financeira
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Acesso ao Sistema</CardTitle>
            <CardDescription>
              Insira suas credenciais para continuar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={formAction} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="username">Matrícula, CPF ou Usuário</Label>
                <Input
                  id="username"
                  name="username"
                  type="text"
                  required
                  placeholder="Ex.: MASTER-JSS0001, 000.000.000-00 ou usuário"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Senha</Label>
                  <span className="text-on-surface-variant text-sm font-medium">
                    Esqueceu a senha?
                  </span>
                </div>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  placeholder="Sua senha"
                />
              </div>

              {state.message && (
                <div className="bg-error-container text-on-error-container rounded-md p-3 text-sm">
                  {state.message}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={isPending}>
                {isPending ? 'Autenticando...' : 'Entrar'}
              </Button>
            </form>
          </CardContent>
          <CardFooter className="border-surface-container flex justify-center border-t pt-6">
            <p className="text-on-surface-variant text-sm">
              Precisa de ajuda?{' '}
              <span className="text-primary font-medium">
                Contate o suporte
              </span>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
