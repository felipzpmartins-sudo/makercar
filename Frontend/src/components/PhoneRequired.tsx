import { Loader2, LogOut, MessageCircle } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { PhoneField } from "@/components/PhoneField";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { authClient, type AuthSession } from "@/services/authClient";
import { saveAuthSession } from "@/utils/authStorage";

/*
 * Pede o WhatsApp corporativo antes de usar o sistema, como a troca de senha
 * obrigatoria. E por ele que o bot do MakerCar avisa sobre as reservas.
 */

interface PhoneRequiredProps {
  session: AuthSession;
  onLogout: () => void;
}

export function PhoneRequired({ session, onLogout }: PhoneRequiredProps) {
  const [phone, setPhone] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      const user = await authClient.updatePhone(phone);
      saveAuthSession({ ...session, user });
      toast.success("WhatsApp salvo.");
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o WhatsApp.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted px-4 py-8 text-foreground">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary-subtle text-primary">
          <MessageCircle className="h-5 w-5" />
        </div>

        <h1 className="mt-5 text-2xl font-bold tracking-tight">Qual é o seu WhatsApp corporativo?</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          O Maki, bot do MakerCar, usa esse número para lembrar você de registrar a retirada e a
          devolução dos veículos. Você pode trocar depois no seu perfil.
        </p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="required-phone">WhatsApp (DDD + número)</Label>
            <PhoneField id="required-phone" value={phone} onChange={setPhone} required autoFocus />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={isSubmitting || !phone.trim()}>
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Salvar e continuar
          </Button>
        </form>

        <Button type="button" variant="ghost" className="mt-3 w-full" onClick={onLogout}>
          <LogOut className="h-4 w-4" />
          Sair
        </Button>
      </div>
    </main>
  );
}
