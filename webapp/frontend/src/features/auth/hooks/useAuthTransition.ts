import { useOutletContext } from 'react-router-dom'

export function useAuthTransition(): string {
  return useOutletContext<string>()
}
