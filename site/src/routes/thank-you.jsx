import { createFileRoute } from '@tanstack/react-router'
import { Receipt } from '../Checkout'
import '../showcase.css'
export const Route = createFileRoute('/thank-you')({ component: () => <Receipt /> })
