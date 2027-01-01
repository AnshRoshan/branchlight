import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
export const metadata:Metadata={title:'Branchlight — Agent trace debugger',description:'Inspect agent traces as trees, investigate unpaired tool declarations, and compare runs of the same task.'};
export default function RootLayout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
