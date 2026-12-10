"use client";

import { FastForward, Printer, RotateCcw, Undo2, XCircle } from "lucide-react";
import { useState } from "react";

import { Button, ConfirmDialog, buttonClasses, useToast } from "@/components/ui";
import { isApiError } from "@/lib/fetcher";

import { useAcceptReturn, useAdvance, useCancelShipment, useReattempt } from "./hooks";
import type { ShipmentDTO } from "./types";

const RTO_TEXT = "This order is with the courier. Cancelling now sends the parcel back to you, and the courier charges for the return.";

/** Re-attempt / Accept return after a failed delivery. */
export function FailedDeliveryActions({ shipment, compact }: { shipment: ShipmentDTO; compact?: boolean }) {
  const toast = useToast();
  const reattempt = useReattempt();
  const accept = useAcceptReturn();
  const [confirm, setConfirm] = useState(false);
  const [instructions, setInstructions] = useState<string | null>(null);
  if (!shipment.needsDecision) return null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          size={compact ? "sm" : "md"}
          icon={<RotateCcw size={16} aria-hidden />}
          loading={reattempt.isPending}
          onClick={() =>
            reattempt.mutate(shipment.id, {
              onSuccess: (r) => {
                if (r.instructions) setInstructions(r.instructions);
                else toast.success("Re-attempt requested from the courier");
              },
              onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't request a re-attempt"),
            })
          }
        >
          Re-attempt
        </Button>
        <Button size={compact ? "sm" : "md"} variant="secondary" icon={<Undo2 size={16} aria-hidden />} onClick={() => setConfirm(true)}>
          Accept return
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Accept the return?"
        description={`The parcel comes back to you. Stock is added back when ${shipment.courierName} returns it${shipment.returnCharge || shipment.courier !== "postex" ? " and a return charge may apply" : ""}.`}
        confirmLabel="Accept return"
        loading={accept.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          accept.mutate(shipment.id, {
            onSuccess: () => {
              setConfirm(false);
              toast.success("Return accepted");
            },
            onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't accept the return"),
          })
        }
      />
      <ConfirmDialog open={Boolean(instructions)} title="Contact the courier" description={instructions ?? ""} confirmLabel="OK" onConfirm={() => setInstructions(null)} onCancel={() => setInstructions(null)} />
    </>
  );
}

/** Print label + cancel booking (before pickup) + dev-only "advance" for the test courier. */
export function ShipmentActions({ shipment, showDevAdvance = process.env.NODE_ENV !== "production" }: { shipment: ShipmentDTO; showDevAdvance?: boolean }) {
  const toast = useToast();
  const cancel = useCancelShipment();
  const advance = useAdvance();
  const [confirm, setConfirm] = useState(false);
  const [rto, setRto] = useState(false);
  const journeyOver = ["delivered", "returned", "cancelled", "lost"].includes(shipment.status);
  // Cancel is free before pickup; on the way it explains the RTO charge. After a failed delivery the seller decides via re-attempt / accept return.
  const showCancel = shipment.canCancel || ["picked_up", "in_transit", "out_for_delivery"].includes(shipment.status);

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {shipment.trackingNumber && shipment.status !== "cancelled" && (
          <a href={shipment.labelPath} target="_blank" rel="noreferrer" className={buttonClasses("secondary", "md")}>
            <Printer size={16} aria-hidden /> Print label
          </a>
        )}
        {showCancel && (
          <Button variant="ghost" icon={<XCircle size={16} aria-hidden />} onClick={() => (shipment.canCancel ? setConfirm(true) : setRto(true))}>
            Cancel booking
          </Button>
        )}
        {showDevAdvance && shipment.testMode && !journeyOver && (
          <Button
            variant="ghost"
            size="md"
            icon={<FastForward size={16} aria-hidden />}
            loading={advance.isPending}
            onClick={() =>
              advance.mutate(
                { id: shipment.id },
                { onSuccess: (s) => toast.success(`Test courier: ${s.courierStatus ?? s.status}`), onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't move the parcel") }
              )
            }
          >
            Test: next step
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        tone="danger"
        title="Cancel the courier booking?"
        description="It's free before the courier picks the parcel up. The order stays open so you can book again."
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        loading={cancel.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          cancel.mutate(
            { id: shipment.id },
            {
              onSuccess: () => {
                setConfirm(false);
                toast.success("Courier booking cancelled");
              },
              onError: (e) => {
                setConfirm(false);
                toast.error(isApiError(e) ? e.message : "Couldn't cancel the booking");
              },
            }
          )
        }
      />
      <ConfirmDialog open={rto} title="Parcel is with the courier" description={`${RTO_TEXT} Wait for the delivery attempt — if it fails you can take the parcel back.`} confirmLabel="OK" onConfirm={() => setRto(false)} onCancel={() => setRto(false)} />
    </>
  );
}
