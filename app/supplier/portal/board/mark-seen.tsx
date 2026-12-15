"use client";

import { useEffect } from "react";
import { markBoardSeen } from "@/lib/supplier-portal/board-seen";

/** Mở trang bảng là coi như đã xem: số đếm trên menu về 0. */
export function MarkBoardSeen() {
  useEffect(() => { markBoardSeen(); }, []);
  return null;
}
