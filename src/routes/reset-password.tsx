import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createRecoveryClient, establishRecoverySession } from "@/lib/auth-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, KeyRound } from "lucide-react";

export const Route = createFileRoute("/reset-password")({
  component: ResetPage,
  head: () => ({ meta: [{ title: "Nueva contraseña — Tech Digest Bot" }] }),
});

function ResetPage() {
  const nav = useNavigate();
  const [recoveryClient] = useState(createRecoveryClient);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionStatus, setSessionStatus] = useState<"loading" | "ready" | "invalid">("loading");

  useEffect(() => {
    let active = true;

    establishRecoverySession(recoveryClient)
      .then(() => {
        if (active) setSessionStatus("ready");
      })
      .catch(() => {
        if (active) setSessionStatus("invalid");
      });

    return () => {
      active = false;
    };
  }, [recoveryClient]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sessionStatus !== "ready") return toast.error("El enlace no es válido o expiró");
    if (password !== confirm) return toast.error("Las contraseñas no coinciden");
    if (password.length < 8) return toast.error("Mínimo 8 caracteres");
    setLoading(true);
    const { error } = await recoveryClient.auth.updateUser({ password });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success("Contraseña actualizada. Ya puedes iniciar sesión.");
    nav({ to: "/login" });
  };

  return (
    <div className="flex min-h-[calc(100vh-7rem)] min-w-0 items-center justify-center px-3 py-6 sm:px-4 sm:py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <KeyRound className="h-5 w-5" />
          </div>
          <CardTitle>Nueva contraseña</CardTitle>
          <CardDescription>Define una nueva contraseña para tu cuenta.</CardDescription>
        </CardHeader>
        <CardContent>
          {sessionStatus === "invalid" ? (
            <div className="space-y-4 text-sm">
              <p className="text-destructive">
                Este enlace no es válido o ya expiró. Solicita uno nuevo para continuar.
              </p>
              <Button asChild className="w-full">
                <Link to="/forgot-password">Solicitar otro enlace</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password">Nueva contraseña</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  disabled={sessionStatus !== "ready"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm">Confirmar</Label>
                <Input
                  id="confirm"
                  type="password"
                  required
                  disabled={sessionStatus !== "ready"}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={loading || sessionStatus !== "ready"}
              >
                {loading || sessionStatus === "loading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Actualizar"
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
