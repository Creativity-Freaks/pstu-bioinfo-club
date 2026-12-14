import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { useRef } from "react";
import { toPng } from "html-to-image";
import QRCode from "qrcode";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type MembershipCardData = {
  name: string;
  member_no: string;
  designation?: string | null;
  department?: string | null;
  academic_session?: string | null;
  membership_type?: string | null;
  membership_status: string;
  photo_url?: string | null;
  issued_at?: string | null;
  verification_token: string;
};

export default function MemberCard({ member }: { member: MembershipCardData }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const verificationUrl = `${window.location.origin}/member/verify/${member.verification_token}`;
  const qr = useQuery({
    queryKey: ["member-card-qr", member.verification_token],
    queryFn: () => QRCode.toDataURL(verificationUrl, { errorCorrectionLevel: "M", margin: 1, width: 180 }),
    enabled: Boolean(member.verification_token),
    staleTime: Infinity,
  });

  const savePng = async () => {
    if (!cardRef.current) return;
    try {
      const image = await toPng(cardRef.current, { cacheBust: true, pixelRatio: 2 });
      const link = document.createElement("a");
      link.download = `${member.member_no || "member-card"}.png`;
      link.href = image;
      link.click();
    } catch {
      window.alert("The card image could not be generated. Please use Print and save it as a PDF.");
    }
  };

  return (
    <section aria-labelledby="member-card-heading" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="member-card-heading" className="text-lg font-semibold">Digital membership card</h2>
          <p className="text-sm text-muted-foreground">Use the QR code to verify your active membership. Public verification never reveals contact details.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}><Printer aria-hidden="true" /> Print / save PDF</Button>
          <Button onClick={savePng} disabled={!qr.data}><Download aria-hidden="true" /> Save PNG</Button>
        </div>
      </div>
      <div className="member-print-area flex justify-center rounded-xl border bg-muted/30 p-4 sm:p-8">
        <div ref={cardRef} className="relative flex min-h-64 w-full max-w-2xl overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground shadow-lg sm:p-8">
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-6">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-xl border border-primary-foreground/30 font-bold">PBC</div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] opacity-80">PSTU</p>
                <p className="font-semibold leading-tight">Bioinformatics Club</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              {member.photo_url ? <img src={member.photo_url} alt={`${member.name} profile`} className="size-16 rounded-xl object-cover" /> : <div aria-hidden="true" className="flex size-16 items-center justify-center rounded-xl bg-primary-foreground/15 text-xl font-semibold">{member.name.slice(0, 1).toUpperCase()}</div>}
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-wider opacity-75">Member</p>
                <p className="truncate text-xl font-bold">{member.name}</p>
                <p className="mt-1 text-sm opacity-85">{member.designation || member.membership_type || "Club Member"}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <p><span className="block text-xs uppercase opacity-70">Member ID</span>{member.member_no}</p>
              <p><span className="block text-xs uppercase opacity-70">Department</span>{member.department || "PSTU"}</p>
              <p><span className="block text-xs uppercase opacity-70">Academic session</span>{member.academic_session || "—"}</p>
              <p><span className="block text-xs uppercase opacity-70">Issued</span>{member.issued_at ? new Date(member.issued_at).toLocaleDateString() : "—"}</p>
            </div>
          </div>
          <div className="ml-4 flex shrink-0 flex-col items-center justify-center gap-2 self-center rounded-xl bg-background p-2 text-foreground">
            {qr.data ? <img src={qr.data} alt={`QR code to verify membership ${member.member_no}`} className="size-24 sm:size-28" /> : <div role="status" className="flex size-24 items-center justify-center text-xs">Preparing QR…</div>}
            <Badge variant="secondary">{member.membership_status}</Badge>
          </div>
        </div>
      </div>
      <style>{`@media print { body * { visibility: hidden !important; } .member-print-area, .member-print-area * { visibility: visible !important; } .member-print-area { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; padding: 0 !important; border: 0 !important; background: white !important; } .member-print-area > div { width: 100% !important; max-width: 720px !important; print-color-adjust: exact; -webkit-print-color-adjust: exact; } }`}</style>
    </section>
  );
}
