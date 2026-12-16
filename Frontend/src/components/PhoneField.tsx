import { Input } from "@/components/ui/input";

/*
 * Campo de celular brasileiro: o +55 fica fixo e a pessoa digita so DDD +
 * numero. O backend normaliza (aceita tambem quem digitar o +55).
 */

interface PhoneFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  autoFocus?: boolean;
}

/** Mostra "5511987654321" como "11 98765-4321" para editar. */
export function phoneForInput(phone: string | null | undefined) {
  if (!phone) return "";
  const match = phone.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return match ? `${match[1]} ${match[2]}-${match[3]}` : phone;
}

export function PhoneField({ id, value, onChange, required, autoFocus }: PhoneFieldProps) {
  return (
    <div className="flex items-center rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
      <span className="border-r border-input px-3 text-sm font-medium text-muted-foreground">+55</span>
      <Input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="11 98765-4321"
        className="border-0 shadow-none focus-visible:ring-0"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        autoFocus={autoFocus}
      />
    </div>
  );
}
