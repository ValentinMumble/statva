import {useRef} from 'react';
import {Box} from '@chakra-ui/react';
import {useDrawer} from '../useDrawer';

/** First in a dialog's content: on phones its grab bar, which with a swipe down closes the dialog (useDrawer). */
const DrawerBar = ({onClose}: {onClose: () => void}) => {
  const barRef = useRef<HTMLDivElement>(null);
  useDrawer(barRef, onClose);

  return (
    <Box ref={barRef} hideFrom="md" flexShrink={0} height="20px" paddingTop="8px" touchAction="none">
      <Box width="38px" height="5px" marginX="auto" borderRadius="full" background="fg.muted" opacity={0.5} />
    </Box>
  );
};

/** What makes a dialog's content a drawer on phones: at the bottom, as wide as the screen, scrolling inside. */
const DRAWER = {
  overscrollBehavior: 'contain',
  mdDown: {
    marginTop: 'auto',
    marginBottom: '0',
    maxWidth: '100%',
    maxHeight: 'calc(100dvh - max(40px, env(safe-area-inset-top) + 10px))',
    overflowY: 'auto',
    borderBottomRadius: '0',
    paddingBottom: 'env(safe-area-inset-bottom)',
  },
} as const;

export {DRAWER, DrawerBar};
