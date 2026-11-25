import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { AnimatedEmoji, preloadStaticEmojiImages, resolveStaticEmojiSource } from './AnimatedEmoji';
import { getAnimatedEmojis, getAnimatedEmojiByChar, searchAnimatedEmojis } from '../../lib/animated-emojis';
import { batchPreloadAnimatedEmojis } from '../../services/animatedEmojiManager';
import { useChatStore } from '../../store/useChatStore';
export { DEFAULT_QUICK_REACTIONS, QUICK_REACTIONS } from '../../services/reactionHistory';
import {
  DEFAULT_QUICK_REACTIONS,
  normalizeReactionChar,
  resolveToChar,
  initReactionHistory,
  getAllFrequentReactionsSync,
  recordReactionUsage,
  subscribeReactionHistory,
} from '../../services/reactionHistory';

const DownIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M19.5869 9.58691C19.9111 9.26278 19.9111 8.73722 19.5869 8.41309C19.2628 8.08898 18.7372 8.08896 18.4131 8.41309L12 14.8262L5.58692 8.41309C5.26278 8.08898 4.73721 8.08896 4.41309 8.41309C4.08899 8.73721 4.08899 9.26279 4.41309 9.58691L11.4131 16.5869C11.5687 16.7426 11.7799 16.8301 12 16.8301C12.2201 16.8301 12.4313 16.7425 12.5869 16.5869L19.5869 9.58691Z"
      fill="currentColor"
    />
  </svg>
);

const SearchIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 16, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M10 2.16992C14.3244 2.16992 17.8301 5.67561 17.8301 10C17.8301 11.8631 17.1774 13.5727 16.0908 14.917L20.5869 19.4131C20.911 19.7372 20.911 20.2628 20.5869 20.5869C20.2628 20.911 19.7372 20.911 19.4131 20.5869L14.917 16.0908C13.5727 17.1774 11.8631 17.8301 10 17.8301C5.67561 17.8301 2.16992 14.3244 2.16992 10C2.16992 5.67561 5.67561 2.16992 10 2.16992ZM10 3.83008C6.5924 3.83008 3.83008 6.5924 3.83008 10C3.83008 13.4076 6.5924 16.1699 10 16.1699C13.4076 16.1699 16.1699 13.4076 16.1699 10C16.1699 6.5924 13.4076 3.83008 10 3.83008Z"
      fill="currentColor"
    />
  </svg>
);

const ReplyIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M11.4644 8.25V6.65731C11.4644 5.5015 11.4644 4.9236 11.2324 4.6454C11.0309 4.40381 10.7276 4.27109 10.4134 4.28712C10.0517 4.30557 9.62726 4.6978 8.77843 5.48226L3.26786 10.575C2.82632 10.983 2.60554 11.187 2.52371 11.426C2.4518 11.636 2.4518 11.864 2.52371 12.074C2.60554 12.313 2.82632 12.517 3.26786 12.925L8.77843 18.0177C9.62726 18.8022 10.0517 19.1944 10.4134 19.2129C10.7276 19.2289 11.0309 19.0962 11.2324 18.8546C11.4644 18.5764 11.4644 17.9985 11.4644 16.8427V15.25C15.3022 15.25 17.8145 16.5567 19.3687 17.8663C20.3276 18.6743 20.8071 19.0783 21.0053 19.0713C21.1929 19.0647 21.3258 18.9875 21.4246 18.828C21.5291 18.6594 21.4335 18.1372 21.2423 17.0929C20.5787 13.468 18.4161 8.25 11.4644 8.25Z"
      fill="currentColor"
    />
  </svg>
);

const EditIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M15.999 3.32715C17.1042 2.22217 18.8958 2.22217 20.001 3.32715L21.1729 4.49902C22.2778 5.60417 22.2778 7.39583 21.1729 8.50098L9.96582 19.708C9.24766 20.4262 8.27343 20.83 7.25781 20.8301H5.5C4.48932 20.8301 3.66992 20.0107 3.66992 19V17.2422C3.67004 16.2266 4.07383 15.2523 4.79199 14.5342L15.999 3.32715ZM5.96582 15.708C5.55897 16.1149 5.3302 16.6668 5.33008 17.2422V19C5.33008 19.0939 5.40611 19.1699 5.5 19.1699H7.25781C7.83317 19.1698 8.38514 18.941 8.79199 18.5342L17.8262 9.5L15 6.67383L5.96582 15.708ZM18.8271 4.50098C18.3703 4.04427 17.6297 4.04427 17.1729 4.50098L16.1738 5.5L19 8.32617L19.999 7.32715C20.4557 6.87027 20.4557 6.12973 19.999 5.67285L18.8271 4.50098Z"
      fill="currentColor"
    />
  </svg>
);

const CopyImageIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M14.5996 2.16992C15.706 2.16992 16.5863 2.16964 17.2949 2.22754C18.013 2.28622 18.6282 2.4089 19.1924 2.69629C20.1012 3.15936 20.8406 3.89879 21.3037 4.80762C21.5911 5.3718 21.7138 5.98697 21.7725 6.70508C21.8304 7.41372 21.8301 8.29398 21.8301 9.40039V14.5996C21.8301 15.706 21.8304 16.5863 21.7725 17.2949C21.7138 18.013 21.5911 18.6282 21.3037 19.1924C20.8406 20.1012 20.1012 20.8406 19.1924 21.3037C18.6282 21.5911 18.013 21.7138 17.2949 21.7725C16.5863 21.8304 15.706 21.8301 14.5996 21.8301H9.40039C8.29398 21.8301 7.41372 21.8304 6.70508 21.7725C5.98697 21.7138 5.3718 21.5911 4.80762 21.3037C3.89879 20.8406 3.15936 20.1012 2.69629 19.1924C2.4089 18.6282 2.28622 18.013 2.22754 17.2949C2.16964 16.5863 2.16992 15.706 2.16992 14.5996V9.40039C2.16992 8.29398 2.16964 7.41372 2.22754 6.70508C2.28622 5.98697 2.4089 5.3718 2.69629 4.80762C3.15936 3.89879 3.89879 3.15936 4.80762 2.69629C5.3718 2.4089 5.98697 2.28622 6.70508 2.22754C7.41372 2.16964 8.29398 2.16992 9.40039 2.16992H14.5996ZM15.7666 11.7559C15.5969 11.6824 15.4041 11.6825 15.2344 11.7559C15.2184 11.7628 15.1309 11.8063 14.9346 12.0693C14.7391 12.3312 14.5088 12.7068 14.1621 13.2725L12.207 16.4609L14.4805 20.1699H14.5996C15.7332 20.1699 16.5339 20.1692 17.1592 20.1182C17.7749 20.0679 18.1481 19.9727 18.4395 19.8242C19.0356 19.5203 19.5203 19.0356 19.8242 18.4395C19.8518 18.3853 19.8754 18.3275 19.8994 18.2666L16.8389 13.2725C16.4921 12.7066 16.2609 12.3313 16.0654 12.0693C15.8711 11.809 15.784 11.7635 15.7666 11.7559ZM8.7666 14.2559C8.59692 14.1824 8.40408 14.1825 8.23438 14.2559C8.21836 14.2628 8.13098 14.3062 7.93457 14.5693C7.7391 14.8313 7.5079 15.2067 7.16113 15.7725L4.93457 19.4043C5.12475 19.5677 5.33455 19.709 5.56055 19.8242C5.85186 19.9727 6.22514 20.0679 6.84082 20.1182C7.46613 20.1692 8.26684 20.1699 9.40039 20.1699H12.5342L9.83887 15.7725C9.49206 15.2066 9.26091 14.8313 9.06543 14.5693C8.87115 14.309 8.78398 14.2635 8.7666 14.2559ZM9.40039 3.83008C8.26684 3.83008 7.46613 3.83077 6.84082 3.88184C6.22514 3.93214 5.85186 4.02735 5.56055 4.17578C4.96435 4.47965 4.47965 4.96435 4.17578 5.56055C4.02735 5.85186 3.93214 6.22514 3.88184 6.84082C3.83077 7.46613 3.83008 8.26684 3.83008 9.40039V14.5996C3.83008 15.7332 3.83077 16.5339 3.88184 17.1592C3.90248 17.4119 3.93143 17.6236 3.96777 17.8057L5.74609 14.9053C6.07601 14.367 6.35276 13.9134 6.60449 13.5762C6.85528 13.2402 7.15592 12.9138 7.5752 12.7324C8.16554 12.4771 8.83547 12.477 9.42578 12.7324C9.84476 12.9139 10.1448 13.2403 10.3955 13.5762C10.642 13.9065 10.9124 14.3483 11.2334 14.8721L12.7461 12.4053C13.076 11.867 13.3528 11.4134 13.6045 11.0762C13.8553 10.7402 14.1559 10.4138 14.5752 10.2324C15.1655 9.97707 15.8355 9.97699 16.4258 10.2324C16.8447 10.4139 17.1448 10.7404 17.3955 11.0762C17.6472 11.4134 17.924 11.867 18.2539 12.4053L20.165 15.5234C20.1665 15.242 20.1699 14.9354 20.1699 14.5996V9.40039C20.1699 8.26684 20.1692 7.46613 20.1182 6.84082C20.0679 6.22514 19.9727 5.85186 19.8242 5.56055C19.5203 4.96435 19.0356 4.47965 18.4395 4.17578C18.1481 4.02735 17.7749 3.93214 17.1592 3.88184C16.5339 3.83077 15.7332 3.83008 14.5996 3.83008H9.40039Z"
      fill="currentColor"
    />
  </svg>
);

const CopyTextIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M15.7998 5.16992C16.3462 5.16992 16.8065 5.16955 17.1816 5.2002C17.5663 5.23165 17.9349 5.30004 18.2852 5.47852C18.8174 5.74979 19.2502 6.18259 19.5215 6.71484C19.7 7.06512 19.7683 7.4337 19.7998 7.81836C19.8305 8.1935 19.8301 8.65384 19.8301 9.2002V17.7998C19.8301 18.3462 19.8305 18.8065 19.7998 19.1816C19.7683 19.5663 19.7 19.9349 19.5215 20.2852C19.2502 20.8174 18.8174 21.2502 18.2852 21.5215C17.9349 21.7 17.5663 21.7683 17.1816 21.7998C16.8065 21.8305 16.3462 21.8301 15.7998 21.8301H10.2002C9.65384 21.8301 9.1935 21.8305 8.81836 21.7998C8.4337 21.7683 8.06512 21.7 7.71484 21.5215C7.18259 21.2502 6.74979 20.8174 6.47852 20.2852C6.30004 19.9349 6.23165 19.5663 6.2002 19.1816C6.16954 18.8065 6.16992 18.3462 6.16992 17.7998V9.2002C6.16992 8.65384 6.16954 8.1935 6.2002 7.81836C6.23165 7.4337 6.30004 7.06512 6.47852 6.71484C6.74979 6.18259 7.18259 5.74979 7.71484 5.47852C8.06512 5.30004 8.4337 5.23165 8.81836 5.2002C9.1935 5.16954 9.65384 5.16992 10.2002 5.16992H15.7998ZM10.2002 6.83008C9.62652 6.83008 9.24595 6.83065 8.9541 6.85449C8.67193 6.87755 8.54615 6.91857 8.46875 6.95801C8.24881 7.07014 8.07014 7.24881 7.95801 7.46875C7.91857 7.54615 7.87755 7.67193 7.85449 7.9541C7.83065 8.24595 7.83008 8.62652 7.83008 9.2002V17.7998C7.83008 18.3735 7.83065 18.754 7.85449 19.0459C7.87755 19.3281 7.91857 19.4538 7.95801 19.5312C8.07014 19.7512 8.24881 19.9299 8.46875 20.042C8.54615 20.0814 8.67193 20.1225 8.9541 20.1455C9.24595 20.1693 9.62652 20.1699 10.2002 20.1699H15.7998C16.3735 20.1699 16.754 20.1693 17.0459 20.1455C17.3281 20.1225 17.4538 20.0814 17.5312 20.042C17.7512 19.9299 17.9299 19.7512 18.042 19.5312C18.0814 19.4538 18.1225 19.3281 18.1455 19.0459C18.1693 18.754 18.1699 18.3735 18.1699 17.7998V9.2002C18.1699 8.62652 18.1693 8.24595 18.1455 7.9541C18.1225 7.67193 18.0814 7.54615 18.042 7.46875C17.9299 7.24881 17.7512 7.07014 17.5312 6.95801C17.4538 6.91857 17.3281 6.87755 17.0459 6.85449C16.754 6.83065 16.3735 6.83008 15.7998 6.83008H10.2002ZM14 2.16992C14.4584 2.16992 14.8301 2.5416 14.8301 3C14.8301 3.4584 14.4584 3.83008 14 3.83008H8.7998C7.9463 3.83008 7.35601 3.83072 6.89746 3.86816C6.44853 3.90484 6.19901 3.97247 6.01465 4.06641C5.60642 4.27444 5.27444 4.60642 5.06641 5.01465C4.97247 5.19901 4.90484 5.44853 4.86816 5.89746C4.83072 6.35601 4.83008 6.9463 4.83008 7.7998V17C4.83008 17.4584 4.4584 17.8301 4 17.8301C3.5416 17.8301 3.16992 17.4584 3.16992 17V7.7998C3.16992 6.97351 3.1696 6.30357 3.21387 5.76172C3.25894 5.21026 3.35489 4.71803 3.58789 4.26074C3.95501 3.54052 4.54052 2.95501 5.26074 2.58789C5.71803 2.35489 6.21026 2.25894 6.76172 2.21387C7.30357 2.1696 7.97351 2.16992 8.7998 2.16992H14Z"
      fill="currentColor"
    />
  </svg>
);

const PinIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M21.3897 7.4879C21.7187 7.81686 21.9922 8.09056 22.1907 8.31378C22.3499 8.49282 22.5344 8.71718 22.6437 8.98084L22.6858 9.09616L22.7314 9.27155C22.9181 10.1502 22.4709 11.0538 21.6376 11.4302C21.3377 11.5655 20.9978 11.58 20.724 11.58C20.4254 11.58 20.0393 11.5576 19.575 11.5303L18.3431 11.4571C18.235 11.4507 18.1754 11.4477 18.1311 11.4467C18.0934 11.4459 18.0903 11.4473 18.1 11.446C18.0674 11.4505 18.0365 11.4645 18.0116 11.4861C18.0189 11.4797 18.0159 11.4813 17.9916 11.5103C17.9631 11.5442 17.9262 11.5911 17.8597 11.6767L16.5546 13.3547C16.337 13.6345 16.2853 13.7053 16.248 13.7731C16.1585 13.9359 16.1083 14.1178 16.103 14.3035C16.1008 14.3808 16.1103 14.4681 16.1562 14.8193L16.2673 15.6693C16.3584 16.3677 16.4315 16.9282 16.4628 17.3563C16.4916 17.7519 16.5012 18.1889 16.3592 18.5579C15.9224 19.6917 14.6874 20.2995 13.5225 19.9541C13.1434 19.8417 12.8033 19.5677 12.5074 19.3036C12.1872 19.0179 11.7878 18.6186 11.29 18.1207L9.1714 16.0022L4.51582 20.6578C4.19169 20.9819 3.66605 20.9819 3.34192 20.6578C3.01792 20.3336 3.01783 19.8079 3.34192 19.4839L7.9975 14.8283L5.87894 12.7097C5.38106 12.2118 4.9818 11.8125 4.69605 11.4923C4.43194 11.1963 4.15794 10.8562 4.04557 10.4772C3.70034 9.31232 4.3081 8.07727 5.44183 7.64051C5.81072 7.4985 6.24776 7.50805 6.64336 7.53693C7.07147 7.5682 7.63193 7.64126 8.33033 7.73235L9.18038 7.84353C9.53155 7.88933 9.6189 7.89887 9.69621 7.8967C9.88193 7.89141 10.0637 7.84119 10.2265 7.75169C10.2944 7.71438 10.3652 7.66275 10.645 7.44509L12.323 6.13998C12.4086 6.07344 12.4554 6.0366 12.4894 6.00809C12.5184 5.9838 12.52 5.98078 12.5136 5.98806C12.5352 5.96314 12.5492 5.93234 12.5536 5.89967C12.5523 5.90956 12.5538 5.9066 12.5529 5.8686C12.552 5.82428 12.5489 5.76466 12.5426 5.65661L12.4694 4.42469C12.4421 3.96033 12.4197 3.57431 12.4197 3.27565C12.4197 3.00185 12.4342 2.6619 12.5695 2.36207C12.9709 1.4734 13.9726 1.02351 14.9035 1.31384L15.0188 1.35596C15.2825 1.46523 15.5069 1.64977 15.6859 1.80895C15.9091 2.00743 16.1828 2.28101 16.5118 2.60997L21.3897 7.4879ZM15.3379 3.78388C14.9937 3.43973 14.7611 3.20813 14.5831 3.04984C14.4693 2.94862 14.4106 2.90717 14.3918 2.89447C14.2729 2.86568 14.1496 2.9203 14.0915 3.02774C14.0888 3.04777 14.0797 3.11856 14.0797 3.27565C14.0798 3.51387 14.0988 3.84142 14.1274 4.32733L14.1992 5.55924C14.2093 5.73052 14.2242 5.9278 14.1978 6.12272C14.1498 6.47646 13.9999 6.8091 13.7655 7.07842C13.6364 7.22675 13.4776 7.3453 13.3422 7.45061L11.6642 8.75572C11.4259 8.94108 11.2368 9.09119 11.0269 9.20664C10.6329 9.42327 10.1925 9.54257 9.74317 9.55536C9.50398 9.56211 9.26533 9.52876 8.96632 9.48976L8.11558 9.37928C7.39657 9.28549 6.89277 9.21985 6.52321 9.19283C6.12607 9.16383 6.02753 9.19442 6.03845 9.19007C5.71266 9.31575 5.53807 9.67074 5.63725 10.0056C5.63339 9.99243 5.66762 10.088 5.93487 10.3875C6.18157 10.6639 6.54024 11.0232 7.05285 11.5358L12.4639 16.9468C12.9765 17.4594 13.3358 17.8181 13.6122 18.0648C13.913 18.3332 14.0082 18.3666 13.9941 18.3624C14.329 18.4617 14.6839 18.2871 14.8096 17.9612C14.8051 17.9726 14.8359 17.8745 14.8069 17.4765C14.7798 17.1069 14.7142 16.6031 14.6204 15.8841L14.5099 15.0334C14.4709 14.7344 14.4376 14.4957 14.4443 14.2565C14.4571 13.8072 14.5764 13.3667 14.793 12.9728C14.9085 12.7629 15.0586 12.5738 15.244 12.3355L16.5491 10.6575C16.6544 10.5221 16.7729 10.3633 16.9213 10.2342C17.1906 9.99985 17.5233 9.84993 17.877 9.80188C18.0719 9.77542 18.2692 9.79042 18.4404 9.8005L19.6724 9.87232C20.1583 9.9009 20.4858 9.91992 20.724 9.91996C20.8794 9.91998 20.9503 9.91031 20.9712 9.90753C21.0792 9.84928 21.1339 9.72645 21.1045 9.60715C21.0911 9.58739 21.0495 9.52866 20.9498 9.41656C20.7915 9.23854 20.5599 9.00594 20.2158 8.66181L15.3379 3.78388Z"
      fill="currentColor"
    />
  </svg>
);

const UnpinIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M12.5694 2.36246C12.9708 1.47378 13.9725 1.0233 14.9034 1.31363L15.0186 1.35562C15.2822 1.46486 15.5066 1.64959 15.6856 1.80875C15.9088 2.0072 16.1829 2.28061 16.5118 2.60953L21.3897 7.48746C21.7186 7.81637 21.992 8.09042 22.1905 8.31363C22.3496 8.49264 22.5343 8.71702 22.6436 8.98062L22.6856 9.09586L22.7315 9.27164C22.9181 10.15 22.4707 11.0534 21.6378 11.4298C21.3379 11.5652 20.9975 11.5803 20.7237 11.5802C20.4251 11.5802 20.0393 11.5577 19.5753 11.5304L18.3428 11.4572C18.2348 11.4508 18.1752 11.4474 18.1309 11.4464C18.1147 11.4461 18.1048 11.4464 18.0997 11.4464C18.0671 11.451 18.0366 11.465 18.0118 11.4865C18.0083 11.4904 18.0016 11.4976 17.9913 11.5099C17.9628 11.5439 17.9259 11.5914 17.8594 11.6769L16.5547 13.3546C16.3372 13.6344 16.2854 13.7058 16.2481 13.7736C16.1587 13.9363 16.1079 14.1183 16.1026 14.3039C16.1005 14.3811 16.1106 14.469 16.1563 14.8195L16.1797 15.006L21.587 20.4132C21.911 20.7374 21.9111 21.263 21.587 21.5871C21.2629 21.9111 20.7373 21.9111 20.4131 21.5871L2.41315 3.58707C2.08903 3.26295 2.08906 2.73738 2.41315 2.41324C2.73728 2.0891 3.26284 2.0891 3.58698 2.41324L8.99225 7.81851L9.17975 7.8439C9.53091 7.88971 9.61904 7.89881 9.69635 7.89664C9.88194 7.8913 10.0639 7.84154 10.2266 7.75211C10.2944 7.71482 10.3651 7.66285 10.6446 7.44547L12.3233 6.1398C12.4086 6.07348 12.4554 6.03642 12.4893 6.00797C12.5182 5.98376 12.5201 5.98116 12.5137 5.98843C12.5353 5.96353 12.5493 5.93221 12.5538 5.89957C12.5525 5.90936 12.5536 5.90615 12.5528 5.86832C12.5518 5.82403 12.5484 5.76423 12.5421 5.6564L12.4688 4.42496C12.4415 3.96061 12.4191 3.57421 12.419 3.27554C12.419 3.00187 12.4342 2.66217 12.5694 2.36246ZM6.02252 9.19644C5.70692 9.32737 5.53919 9.67662 5.63678 10.006C5.63285 9.99264 5.6671 10.0881 5.93463 10.3878C6.1813 10.6642 6.54041 11.0229 7.0528 11.5353L12.4639 16.9464C12.9765 17.459 13.336 17.8179 13.6124 18.0646C13.9109 18.3311 14.0066 18.3661 13.9942 18.3625C14.3238 18.46 14.6711 18.2917 14.8018 17.9757L16.002 19.1759C15.4244 19.897 14.452 20.2297 13.5225 19.9543C13.1435 19.8418 12.8029 19.568 12.5069 19.3039C12.1867 19.0181 11.788 18.6181 11.2901 18.1203L9.17096 16.0021L4.51569 20.6574C4.19155 20.9815 3.66598 20.9815 3.34186 20.6574C3.01797 20.3332 3.01785 19.8076 3.34186 19.4836L7.99713 14.8283L5.87897 12.7101C5.38122 12.2124 4.98208 11.8125 4.69635 11.4923C4.43232 11.1965 4.15743 10.8566 4.04498 10.4777C3.76951 9.54821 4.10225 8.57487 4.8233 7.99722L6.02252 9.19644ZM14.3917 2.89468C14.2728 2.86588 14.149 2.92005 14.0909 3.0275C14.0882 3.04762 14.0792 3.11868 14.0792 3.27554C14.0792 3.51376 14.0984 3.84143 14.127 4.3273L14.1993 5.55875C14.2093 5.72989 14.2237 5.92746 14.1973 6.12222C14.1493 6.47583 13.9999 6.80903 13.7657 7.07828C13.6366 7.22659 13.4772 7.34505 13.3419 7.45035L11.6641 8.75601C11.4259 8.94132 11.2363 9.09078 11.0264 9.20621C10.8824 9.28541 10.7318 9.35059 10.5772 9.40347L14.5948 13.4211C14.6475 13.2666 14.7139 13.1167 14.793 12.9728C14.9085 12.763 15.0589 12.5734 15.2442 12.3351L16.5489 10.6574C16.6541 10.5221 16.7728 10.3636 16.921 10.2345C17.1902 10.0002 17.5233 9.84996 17.877 9.80191C18.0718 9.77549 18.2693 9.79086 18.4405 9.80093L19.6719 9.87222C20.1577 9.9008 20.4855 9.92002 20.7237 9.92007C20.8784 9.92009 20.9494 9.9102 20.9708 9.90738C21.0785 9.84921 21.1336 9.72671 21.1046 9.60757C21.0912 9.58785 21.049 9.52832 20.9493 9.41617C20.791 9.23826 20.5596 9.00595 20.2159 8.66226L15.338 3.78433C14.9939 3.44027 14.7611 3.20824 14.5831 3.04996C14.4694 2.94892 14.4106 2.90748 14.3917 2.89468Z"
      fill="currentColor"
    />
  </svg>
);

const DownloadIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M19.5869 11.5869C19.911 11.2628 19.911 10.7372 19.5869 10.4131C19.2627 10.089 18.7372 10.089 18.413 10.4131L12.83 15.9961L12.83 4C12.83 3.5416 12.4583 3.16992 11.9999 3.16992C11.5416 3.16996 11.1699 3.54163 11.1699 4L11.1699 15.9961L5.58685 10.4131C5.26272 10.089 4.73715 10.089 4.41303 10.4131C4.08893 10.7372 4.08893 11.2628 4.41303 11.5869L11.413 18.5869C11.5687 18.7426 11.7798 18.8301 11.9999 18.8301C12.2201 18.8301 12.4312 18.7425 12.5869 18.5869L19.5869 11.5869ZM18.83 22C18.83 21.5416 18.4583 21.1699 17.9999 21.1699L5.99994 21.1699C5.54157 21.17 5.16986 21.5416 5.16986 22C5.16986 22.4584 5.54157 22.83 5.99994 22.8301L17.9999 22.8301C18.4583 22.8301 18.83 22.4584 18.83 22Z"
      fill="currentColor"
    />
  </svg>
);

const ForwardIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <g clipPath="url(#clip_forward_k)">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12.5361 8.24989V6.6572C12.5361 5.50139 12.5361 4.92349 12.7681 4.64529C12.9695 4.40371 13.2729 4.27098 13.5871 4.28701C13.9488 4.30546 14.3732 4.69769 15.2221 5.48215L20.7326 10.5748C21.1742 10.9829 21.3949 11.1869 21.4768 11.4259C21.5487 11.6359 21.5487 11.8639 21.4768 12.0739C21.3949 12.3128 21.1742 12.5169 20.7326 12.9249L15.2221 18.0176C14.3732 18.8021 13.9488 19.1943 13.5871 19.2128C13.2729 19.2288 12.9695 19.0961 12.7681 18.8545C12.5361 18.5763 12.5361 17.9984 12.5361 16.8426V15.2499C8.69826 15.2499 6.18595 16.5566 4.6318 17.8662C3.67288 18.6742 3.19342 19.0782 2.9952 19.0712C2.80762 19.0646 2.67469 18.9874 2.57586 18.8279C2.47142 18.6592 2.56701 18.1371 2.75818 17.0928C3.42178 13.4679 5.58436 8.24989 12.5361 8.24989Z"
        fill="currentColor"
      />
    </g>
    <defs>
      <clipPath id="clip_forward_k">
        <rect width="24" height="24" fill="white" transform="matrix(-1 0 0 1 24 0)" />
      </clipPath>
    </defs>
  </svg>
);

const SelectIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M12 1.16992C17.9812 1.16992 22.8301 6.01876 22.8301 12C22.8301 17.9812 17.9812 22.8301 12 22.8301C6.01876 22.8301 1.16992 17.9812 1.16992 12C1.16992 6.01876 6.01876 1.16992 12 1.16992ZM12 2.83008C6.93555 2.83008 2.83008 6.93555 2.83008 12C2.83008 17.0645 6.93555 21.1699 12 21.1699C17.0645 21.1699 21.1699 17.0645 21.1699 12C21.1699 6.93555 17.0645 2.83008 12 2.83008ZM15.8164 7.5293C16.0762 7.15197 16.5931 7.05683 16.9707 7.31641C17.348 7.57621 17.4432 8.09313 17.1836 8.4707L11.6836 16.4707C11.5375 16.6828 11.3011 16.8154 11.0439 16.8291C10.7866 16.8427 10.5378 16.7356 10.3701 16.54L7.37012 13.04C7.07182 12.692 7.11199 12.1684 7.45996 11.8701C7.80797 11.5718 8.33155 11.612 8.62988 11.96L10.9268 14.6396L15.8164 7.5293Z"
      fill="currentColor"
    />
  </svg>
);

const DeleteIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path
      d="M18.5918 7.1748C19.0473 7.22548 19.3758 7.63624 19.3252 8.0918L18.2998 17.3213C18.2173 18.0634 18.1505 18.6676 18.0576 19.1553C17.9628 19.6531 17.8302 20.0937 17.583 20.498C17.1913 21.1387 16.6195 21.6502 15.9395 21.9688C15.5103 22.1697 15.058 22.2527 14.5527 22.292C14.0578 22.3305 13.4506 22.3301 12.7041 22.3301H11.2959C10.5494 22.3301 9.94218 22.3305 9.44727 22.292C8.94203 22.2527 8.48972 22.1697 8.06055 21.9688C7.38051 21.6502 6.80869 21.1387 6.41699 20.498C6.16979 20.0937 6.03723 19.6531 5.94238 19.1553C5.84947 18.6676 5.78265 18.0634 5.7002 17.3213L4.6748 8.0918C4.62419 7.63624 4.95267 7.22548 5.4082 7.1748C5.86376 7.12419 6.27452 7.45267 6.3252 7.9082L7.35059 17.1387C7.43588 17.9063 7.49521 18.4351 7.57324 18.8447C7.64935 19.2442 7.7329 19.4665 7.83398 19.6318C8.05588 19.9948 8.37944 20.2844 8.76465 20.4648C8.94017 20.5471 9.17066 20.6052 9.57617 20.6367C9.99186 20.669 10.5238 20.6699 11.2959 20.6699H12.7041C13.4762 20.6699 14.0081 20.669 14.4238 20.6367C14.8293 20.6052 15.0598 20.5471 15.2354 20.4648C15.6206 20.2844 15.9441 19.9948 16.166 19.6318C16.2671 19.4665 16.3506 19.2442 16.4268 18.8447C16.5048 18.4351 16.5641 17.9063 16.6494 17.1387L17.6748 7.9082C17.7255 7.45267 18.1362 7.12419 18.5918 7.1748ZM9.69434 8.67188C10.1516 8.64139 10.5474 8.98718 10.5781 9.44434L11.0781 16.9443C11.1086 17.4016 10.7628 17.7974 10.3057 17.8281C9.84843 17.8586 9.4526 17.5128 9.42188 17.0557L8.92188 9.55566C8.89139 9.09843 9.23718 8.7026 9.69434 8.67188ZM14.3057 8.67188C14.7628 8.7026 15.1086 9.09843 15.0781 9.55566L14.5781 17.0557C14.5474 17.5128 14.1516 17.8586 13.6943 17.8281C13.2372 17.7974 12.8914 17.4016 12.9219 16.9443L13.4219 9.44434C13.4526 8.98718 13.8484 8.64139 14.3057 8.67188ZM12 0.669922C12.4544 0.669922 12.8367 0.670028 13.1504 0.691406C13.4716 0.71332 13.7812 0.760748 14.083 0.885742C14.7763 1.17297 15.327 1.72366 15.6143 2.41699C15.7393 2.71875 15.7867 3.02844 15.8086 3.34961C15.8246 3.58416 15.8271 3.85713 15.8281 4.16992H20C20.4584 4.16992 20.8301 4.5416 20.8301 5C20.8301 5.4584 20.4584 5.83008 20 5.83008H4C3.5416 5.83008 3.16992 5.4584 3.16992 5C3.16992 4.5416 3.5416 4.16992 4 4.16992H8.17188C8.17292 3.85713 8.17542 3.58416 8.19141 3.34961C8.21332 3.02844 8.26075 2.71875 8.38574 2.41699C8.67297 1.72366 9.22366 1.17297 9.91699 0.885742C10.2188 0.760748 10.5284 0.71332 10.8496 0.691406C11.1633 0.670028 11.5456 0.669922 12 0.669922ZM12 2.33008C11.5227 2.33008 11.206 2.33002 10.9619 2.34668C10.726 2.36279 10.6185 2.39176 10.5527 2.41895C10.2661 2.53769 10.0377 2.76605 9.91895 3.05273C9.89176 3.11853 9.86279 3.22596 9.84668 3.46191C9.8342 3.64482 9.83197 3.86858 9.83105 4.16992H14.1689C14.168 3.86858 14.1658 3.64482 14.1533 3.46191C14.1372 3.22596 14.1082 3.11853 14.0811 3.05273C13.9623 2.76605 13.7339 2.53769 13.4473 2.41895C13.3815 2.39176 13.274 2.36279 13.0381 2.34668C12.794 2.33002 12.4773 2.33008 12 2.33008Z"
      fill="currentColor"
    />
  </svg>
);

const RetryIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
    <path d="M21 2v6h-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3 12a9 9 0 0 1 15-6.7L21 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M3 22v-6h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M21 12a9 9 0 0 1-15 6.7L3 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  messageIndex: number;
  messageId?: string;
  isOwn: boolean;
  type: 'text' | 'singleImage' | 'multipleImages' | 'file' | 'sticker';
  hasMultipleImages: boolean;
  isFailed?: boolean;
}

export const clampMenuPosition = (
  x: number,
  y: number,
  menuWidth = 296,
  menuHeight = 360
) => {
  const { innerWidth, innerHeight } = window;
  let adjustedX = x;
  let adjustedY = y;

  const OFFSET_FROM_SIDE = 16;

  if (x + menuWidth > innerWidth - OFFSET_FROM_SIDE) adjustedX = innerWidth - menuWidth - OFFSET_FROM_SIDE;
  if (y + menuHeight > innerHeight - OFFSET_FROM_SIDE) adjustedY = innerHeight - menuHeight - OFFSET_FROM_SIDE;
  if (adjustedX < OFFSET_FROM_SIDE) adjustedX = OFFSET_FROM_SIDE;
  if (adjustedY < OFFSET_FROM_SIDE) adjustedY = OFFSET_FROM_SIDE;

  return { x: adjustedX, y: adjustedY };
};

interface ReactionGridItem {
  id: string;
  char: string;
  file: string;
  path: string;
  name?: string;
}

const GRID_COLS = 7;
const GRID_ROW_HEIGHT = 40;
const GRID_PADDING_Y = 8;

const VirtualAnimatedReactionGrid: React.FC<{
  items: ReactionGridItem[];
  viewportHeight: number;
  isAnimationEnabled: boolean;
  onSelect: (char: string, e: React.MouseEvent) => void;
}> = React.memo(({ items, viewportHeight, isAnimationEnabled, onSelect }) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setScrollTop(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [items.length]);

  useEffect(() => {
    return () => {
      if (scrollStopTimerRef.current) {
        clearTimeout(scrollStopTimerRef.current);
        scrollStopTimerRef.current = null;
      }
    };
  }, []);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    setScrollTop(nextTop);
    setIsScrolling(true);
    if (scrollStopTimerRef.current) {
      clearTimeout(scrollStopTimerRef.current);
    }
    scrollStopTimerRef.current = setTimeout(() => {
      scrollStopTimerRef.current = null;
      setIsScrolling(false);
    }, 110);
  }, []);

  const totalRows = Math.ceil(items.length / GRID_COLS);
  const contentHeight = totalRows * GRID_ROW_HEIGHT + GRID_PADDING_Y * 2;
  const startRow = Math.max(0, Math.floor((scrollTop - GRID_PADDING_Y) / GRID_ROW_HEIGHT) - 1);
  const endRow = Math.min(totalRows - 1, Math.ceil((scrollTop + viewportHeight) / GRID_ROW_HEIGHT) + 1);

  useEffect(() => {
    if (!isAnimationEnabled || isScrolling) return;
    const lookaheadStart = Math.max(0, startRow * GRID_COLS);
    const lookaheadEnd = Math.min(items.length, (endRow + 3) * GRID_COLS);
    const tgsSlice: string[] = [];
    const webpSlice: string[] = [];
    for (let i = lookaheadStart; i < lookaheadEnd; i++) {
      const it = items[i];
      if (!it) continue;
      const tgsUrl = it.path || `/stickers/RestrictedEmoji_tgs/${it.file}`;
      if (tgsUrl) tgsSlice.push(tgsUrl);
      const webpUrl = resolveStaticEmojiSource(it.path, it.file, it.id, it.char);
      if (webpUrl) webpSlice.push(webpUrl);
    }
    if (webpSlice.length > 0) preloadStaticEmojiImages(webpSlice);
    if (tgsSlice.length > 0) batchPreloadAnimatedEmojis(tgsSlice.slice(0, 24));
  }, [startRow, endRow, items, isAnimationEnabled, isScrolling]);

  const rowsToRender: { rowIndex: number; rowItems: ReactionGridItem[] }[] = [];
  for (let r = startRow; r <= endRow; r++) {
    const startIdx = r * GRID_COLS;
    rowsToRender.push({
      rowIndex: r,
      rowItems: items.slice(startIdx, startIdx + GRID_COLS),
    });
  }

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      className="w-full h-full overflow-y-auto overflow-x-hidden custom-scrollbar px-2"
      style={{ contain: 'strict' }}
    >
      <div style={{ height: contentHeight, position: 'relative', width: '100%' }}>
        {rowsToRender.map(({ rowIndex, rowItems }) => (
          <div
            key={rowIndex}
            className="grid grid-cols-7 absolute left-0 right-0"
            style={{
              top: GRID_PADDING_Y + rowIndex * GRID_ROW_HEIGHT,
              height: GRID_ROW_HEIGHT,
            }}
          >
            {rowItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => onSelect(item.char, e)}
                aria-label={item.name || item.char}
                className="flex items-center justify-center w-[40px] h-[40px] rounded-[10px] cursor-pointer transition-transform duration-150 ease-out hover:scale-115 active:scale-95 bg-transparent border-0 p-0 select-none"
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.12))';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                <span className="pointer-events-none flex items-center justify-center select-none" style={{ width: '28px', height: '28px' }}>
                  <AnimatedEmoji
                    emoji={item.char}
                    id={item.id}
                    file={item.file}
                    src={item.path}
                    size={28}
                    autoplay={isAnimationEnabled}
                    isPlaying={isAnimationEnabled ? !isScrolling : false}
                    loop={true}
                    playOnHover={false}
                    staticOnly={!isAnimationEnabled}
                    deferLoad={isScrolling}
                    renderer="canvas"
                    playbackPriority={2}
                    fallback={<span className="emoji-font" style={{ fontSize: '22px', lineHeight: 1 }}>{item.char}</span>}
                  />
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
});
VirtualAnimatedReactionGrid.displayName = 'VirtualAnimatedReactionGrid';

interface QuickReactionHeaderProps {
  onSelectReaction?: (emoji: string, sourceRect?: { left: number; top: number; width: number; height: number } | null) => void;
  onCloseMenu: () => void;
  isExpanded: boolean;
  setIsExpanded: (val: boolean) => void;
  expandedHeight?: number;
  isOwn?: boolean;
}

export const QuickReactionHeader: React.FC<QuickReactionHeaderProps> = ({
  onSelectReaction,
  onCloseMenu,
  isExpanded,
  setIsExpanded,
  expandedHeight = 320,
  isOwn = false,
}) => {
  const { t } = useTranslation();
  const emojiAutoplayReactions = useChatStore((s) => s.emojiAutoplayReactions);
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const isEmojiAnimationEnabled = Boolean(emojiAutoplayReactions && chatElementAnimations !== false);

  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => getAllFrequentReactionsSync());

  useEffect(() => {
    const initialChars = getAllFrequentReactionsSync().slice(0, 14);
    const tgsUrls: string[] = [];
    const webpUrls: string[] = [];
    for (const ch of initialChars) {
      const resolved = normalizeReactionChar(resolveToChar(ch)) || resolveToChar(ch);
      const anim = getAnimatedEmojiByChar(resolved);
      if (anim) {
        tgsUrls.push(anim.path || `/stickers/RestrictedEmoji_tgs/${anim.file}`);
      }
      const staticSrc = resolveStaticEmojiSource(anim?.path, anim?.file, anim?.id, resolved);
      if (staticSrc) {
        webpUrls.push(staticSrc);
      }
    }
    if (webpUrls.length > 0) preloadStaticEmojiImages(webpUrls);
    if (tgsUrls.length > 0) batchPreloadAnimatedEmojis(tgsUrls);

    initReactionHistory().then((list) => {
      setRecentEmojis(list);
    });
    return subscribeReactionHistory((list) => {
      setRecentEmojis(list);
    });
  }, []);

  const handleSelect = useCallback(
    (
      rawEmoji: string,
      sourceRectOrEvent?: { left: number; top: number; width: number; height: number } | React.MouseEvent
    ) => {
      const emoji = resolveToChar(rawEmoji);
      let sourceRect: { left: number; top: number; width: number; height: number } | null = null;
      if (sourceRectOrEvent && 'left' in sourceRectOrEvent && typeof (sourceRectOrEvent as any).left === 'number') {
        sourceRect = sourceRectOrEvent as { left: number; top: number; width: number; height: number };
      } else if (sourceRectOrEvent && 'currentTarget' in sourceRectOrEvent) {
        const rect = (sourceRectOrEvent.currentTarget as HTMLElement)?.getBoundingClientRect?.();
        if (rect) {
          sourceRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        }
      }
      onSelectReaction?.(emoji, sourceRect);
      recordReactionUsage(emoji);
      onCloseMenu();
    },
    [onSelectReaction, onCloseMenu]
  );

  useEffect(() => {
    if (!isExpanded) {
      setSearchQuery('');
    } else if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isExpanded]);

  const reactionItems: ReactionGridItem[] = useMemo(() => {
    const q = searchQuery.trim();
    if (q) {
      return searchAnimatedEmojis(q).map((item) => ({
        id: item.id,
        char: item.char,
        file: item.file,
        path: item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`,
        name: item.name,
      }));
    }

    const list: ReactionGridItem[] = [];
    const seenIds = new Set<string>();
    const seenChars = new Set<string>();

    const addAnimItem = (item: { id: string; char: string; file: string; path: string; name?: string }) => {
      if (seenIds.has(item.id) || seenChars.has(item.char)) return;
      seenIds.add(item.id);
      seenChars.add(item.char);
      list.push({
        id: item.id,
        char: item.char,
        file: item.file,
        path: item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`,
        name: item.name,
      });
    };

    for (const raw of recentEmojis) {
      const ch = normalizeReactionChar(resolveToChar(raw)) || resolveToChar(raw);
      const anim = getAnimatedEmojiByChar(ch);
      if (anim) addAnimItem(anim);
    }
    const allAnimated = getAnimatedEmojis();
    for (let i = 0; i < allAnimated.length; i++) {
      addAnimItem(allAnimated[i]);
    }
    return list;
  }, [recentEmojis, searchQuery]);

  const quickBarEmojis = useMemo(() => {
    const picked: string[] = [];
    const seen = new Set<string>();
    for (const raw of recentEmojis) {
      const ch = normalizeReactionChar(resolveToChar(raw)) || resolveToChar(raw);
      if (ch && !seen.has(ch)) {
        seen.add(ch);
        picked.push(ch);
        if (picked.length >= 7) break;
      }
    }
    for (const c of DEFAULT_QUICK_REACTIONS) {
      if (picked.length >= 7) break;
      if (!seen.has(c)) {
        seen.add(c);
        picked.push(c);
      }
    }
    return picked;
  }, [recentEmojis]);

  return (
    <div className="relative select-none" style={{ width: '296px' }}>
      <motion.div
        initial={false}
        animate={{
          height: isExpanded ? expandedHeight : 44,
          borderRadius: isExpanded ? 16 : 22,
        }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="overflow-hidden flex flex-col w-full relative z-[2]"
        style={{
          border: 'none',
          boxShadow: isExpanded ? 'var(--tg-menu-shadow, 0 8px 32px rgba(0, 0, 0, 0.45))' : 'var(--tg-menu-shadow, 0 4px 16px rgba(0, 0, 0, 0.35))',
          willChange: 'height, border-radius',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
            backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            contain: 'strict',
          }}
        />
        <div className="flex items-center justify-between px-2 w-full h-[44px] flex-shrink-0 relative z-[20]">
        <div
          className="flex-1 min-w-0 h-full flex items-center mr-1"
          style={{ overflow: isExpanded ? 'hidden' : 'visible' }}
        >
          <AnimatePresence mode="wait" initial={false}>
            {!isExpanded ? (
              <motion.div
                key="collapsed-reactions"
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-[2px] h-full"
              >
                {quickBarEmojis.map((resolvedChar) => (
                    <button
                      key={resolvedChar}
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => handleSelect(resolvedChar, e)}
                      aria-label={resolvedChar}
                      className="flex items-center justify-center flex-shrink-0 cursor-pointer transition-transform duration-150 ease-out hover:scale-125"
                      style={{
                        lineHeight: 1,
                        width: '34px',
                        height: '34px',
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        userSelect: 'none',
                        borderRadius: '50%',
                      }}
                    >
                      <span className="pointer-events-none flex items-center justify-center select-none" style={{ width: '28px', height: '28px' }}>
                        <AnimatedEmoji
                          emoji={resolvedChar}
                          size={28}
                          autoplay={isEmojiAnimationEnabled}
                          loop={true}
                          playOnHover={false}
                          staticOnly={!isEmojiAnimationEnabled}
                          renderer="canvas"
                          playbackPriority={2}
                          fallback={<span className="emoji-font" style={{ fontSize: '24px', lineHeight: 1 }}>{resolvedChar}</span>}
                        />
                      </span>
                    </button>
                ))}
              </motion.div>
            ) : (
              <motion.div
                key="expanded-search"
                initial={{ opacity: 0, x: 6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 6 }}
                transition={{ duration: 0.2 }}
                className="relative flex-1 flex items-center rounded-full px-2.5"
                style={{
                  backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))',
                  border: 'none',
                  height: '32px',
                }}
              >
                <SearchIcon size={16} style={{ color: 'var(--text-dim, #8e8e93)', marginRight: '6px', flexShrink: 0 }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('common.search', 'Поиск')}
                  className="w-full bg-transparent border-none outline-none text-[13px]"
                  style={{
                    color: 'var(--text-main, #ffffff)',
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsExpanded(!isExpanded);
          }}
          aria-label={isExpanded ? t('common.collapse', 'Свернуть') : t('common.expand', 'Развернуть')}
          className="w-8 h-8 rounded-full transition-colors flex items-center justify-center flex-shrink-0 cursor-pointer ml-1"
          style={{
            backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))',
            color: 'var(--text-main, #ffffff)',
            border: 'none',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.16))';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))';
          }}
        >
          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <DownIcon size={18} />
          </motion.div>
        </button>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 w-full overflow-hidden relative z-[1]"
            style={{ height: expandedHeight - 44 }}
          >
            <VirtualAnimatedReactionGrid
              items={reactionItems}
              viewportHeight={expandedHeight - 44}
              isAnimationEnabled={isEmojiAnimationEnabled}
              onSelect={handleSelect}
            />
          </motion.div>
        )}
      </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {!isExpanded && (
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={{ duration: 0.15 }}
            style={{ pointerEvents: 'none' }}
          >
            <div
              style={{
                position: 'absolute',
                width: '14px',
                height: '14px',
                borderRadius: '50%',
                backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
                backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                bottom: '-7px',
                ...(isOwn ? { right: '22px' } : { left: '22px' }),
                boxShadow: 'var(--tg-menu-shadow, 0 2px 6px rgba(0, 0, 0, 0.35))',
                zIndex: 1,
              }}
            />
            <div
              style={{
                position: 'absolute',
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
                backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                bottom: '-18px',
                ...(isOwn ? { right: '14px' } : { left: '14px' }),
                boxShadow: 'var(--tg-menu-shadow, 0 2px 4px rgba(0, 0, 0, 0.3))',
                zIndex: 1,
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface MessageContextMenuProps {
  menu: ContextMenuState;
  setMenu: React.Dispatch<React.SetStateAction<ContextMenuState>>;
  onReply: () => void;
  onEdit: () => void;
  onPin: () => void;
  onDelete: () => void;
  isPinned: boolean;
  onCopy?: () => void;
  onCopyImage?: () => void;
  onSaveAs?: () => void;
  onForward?: () => void;
  onSelect: () => void;
  onSelectReaction?: (emoji: string, sourceRect?: { left: number; top: number; width: number; height: number } | null) => void;
  canManageMessages?: boolean;
  onRetry?: () => void;
}

export const MessageContextMenu: React.FC<MessageContextMenuProps> = ({
  menu,
  setMenu,
  onReply,
  onEdit,
  onPin,
  onDelete,
  isPinned,
  onCopy,
  onCopyImage,
  onSaveAs,
  onForward,
  onSelect,
  onSelectReaction,
  canManageMessages,
  onRetry,
}) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu((prev) => ({ ...prev, visible: false }));
      }
    };
    if (menu.visible) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [menu.visible, setMenu]);

  if (!menu.visible) return null;

  const close = () => setMenu((prev) => ({ ...prev, visible: false }));

  const items: { label: string; onClick: () => void; icon: React.ReactNode; isDanger?: boolean }[] = [];

  if (menu.isFailed && onRetry) {
    items.push({
      label: t('common.retry', 'Повторить'),
      onClick: onRetry,
      icon: <RetryIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false) {
    items.push({
      label: t('common.reply', 'Ответить'),
      onClick: onReply,
      icon: <ReplyIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false && menu.isOwn && (menu.type === 'text' || menu.type === 'singleImage')) {
    items.push({
      label: t('common.edit', 'Изменить'),
      onClick: onEdit,
      icon: <EditIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.type === 'singleImage' && onCopyImage) {
    items.push({
      label: t('chatWindow.copy_image', 'Копировать изображение'),
      onClick: onCopyImage,
      icon: <CopyImageIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.type === 'text' && onCopy) {
    items.push({
      label: t('chatWindow.copy_text', 'Копировать текст'),
      onClick: onCopy,
      icon: <CopyTextIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false) {
    items.push({
      label: isPinned ? t('common.unpin', 'Открепить') : t('common.pin', 'Закрепить'),
      onClick: onPin,
      icon: isPinned ? <UnpinIcon size={20} /> : <PinIcon size={20} />,
      isDanger: false,
    });
  }

  if ((menu.type === 'singleImage' || menu.type === 'multipleImages' || menu.type === 'file') && onSaveAs) {
    items.push({
      label: t('chatWindow.download', 'Загрузка'),
      onClick: onSaveAs,
      icon: <DownloadIcon size={20} />,
      isDanger: false,
    });
  }

  if (onForward) {
    items.push({
      label: t('common.forward', 'Переслать'),
      onClick: onForward,
      icon: <ForwardIcon size={20} />,
      isDanger: false,
    });
  }

  items.push({
    label: t('chatWindow.select', 'Выбрать'),
    onClick: onSelect,
    icon: <SelectIcon size={20} />,
    isDanger: false,
  });

  if (canManageMessages !== false) {
    items.push({
      label: t('common.delete', 'Удалить'),
      onClick: onDelete,
      icon: <DeleteIcon size={20} />,
      isDanger: true,
    });
  }

  return (
    <motion.div
      ref={menuRef}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.12 }}
      className="fixed z-[300] select-none flex flex-col"
      style={{
        left: menu.x,
        top: menu.y,
        transformOrigin: menu.isOwn ? 'top right' : 'top left',
        width: '296px',
      }}
    >
      <div className="relative z-[2] w-full">
        <QuickReactionHeader
          onSelectReaction={onSelectReaction}
          onCloseMenu={close}
          isExpanded={isExpanded}
          setIsExpanded={setIsExpanded}
          expandedHeight={320}
          isOwn={menu.isOwn}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{
          opacity: isExpanded ? 0 : 1,
          scale: isExpanded ? 0.95 : 1,
          y: isExpanded ? -6 : 0,
          pointerEvents: isExpanded ? 'none' : 'auto',
        }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="select-none overflow-hidden absolute top-[56px] z-[1]"
        style={{
          left: menu.isOwn ? 0 : 'auto',
          right: menu.isOwn ? 'auto' : 0,
          minWidth: '180px',
          width: 'max-content',
          backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
          backdropFilter: 'blur(50px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(50px) saturate(1.4)',
          borderRadius: '16px',
          border: 'none',
          boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.44))',
          padding: '4px 0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {items.map((item, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              item.onClick();
              close();
            }}
            className="flex items-center text-[14px] leading-[14px] font-[500] normal-case transition-all cursor-pointer select-none active:scale-[0.96]"
            style={{
              height: '32px',
              padding: '4px 12px',
              margin: '0 4px',
              color: item.isDanger ? '#ff595a' : 'var(--text-main, #ffffff)',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: 'transparent',
              textAlign: 'start',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = item.isDanger
                ? 'rgba(255, 89, 90, 0.12)'
                : 'var(--tg-menu-item-hover, var(--surface-hover, rgba(255, 255, 255, 0.08)))';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '20px',
                height: '20px',
                marginInlineEnd: '20px',
                flexShrink: 0,
                color: item.isDanger ? '#ff595a' : 'currentColor',
              }}
            >
              {item.icon}
            </span>
            <span className="whitespace-nowrap" style={{ paddingRight: '12px' }}>
              {item.label}
            </span>
          </button>
        ))}
      </motion.div>
    </motion.div>
  );
};
