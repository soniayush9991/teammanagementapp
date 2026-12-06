import { createContext, useContext } from "react";

export type ToastFn = (msg: string, error?: boolean) => void;
export const ToastContext = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastContext);
