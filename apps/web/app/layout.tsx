import './globals.css';

export const metadata = {
  title: 'Service Report Signing',
  description: 'Self-hosted service report signing',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
