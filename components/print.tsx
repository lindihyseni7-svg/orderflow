"use client";

import { Printer } from "lucide-react";
import { Button } from "./ui";

export const Print = () => <div className="no-print mb-8 flex items-center gap-4 rounded-md bg-ground p-4"><Button look="main" onClick={() => print()}><Printer size={17} aria-hidden />Print</Button><span className="text-soft">This line is not printed.</span></div>;
