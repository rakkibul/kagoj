// Starter projects. Each template: { id, name, description, files: { path: text } }

const article = String.raw`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}
\usepackage{hyperref}

\title{My First Document}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
A short summary of what this document is about.
\end{abstract}

\section{Introduction}
Welcome to Kagoj! Edit this text on the left and press \textbf{Compile}
(or \texttt{Ctrl+S}) to see the PDF on the right.

\section{Some mathematics}
The quadratic formula is
\begin{equation}
  x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}.
  \label{eq:quadratic}
\end{equation}
Equation~\eqref{eq:quadratic} has two roots when $b^2 > 4ac$.

\subsection{A list}
\begin{itemize}
  \item First item
  \item Second item with inline math $\int_0^1 x^2\,dx = \tfrac13$
\end{itemize}

\end{document}
`;

const paper = {
  'main.tex': String.raw`\documentclass[11pt,a4paper]{article}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath, amssymb, amsthm}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage[numbers]{natbib}
\usepackage{hyperref}

\newtheorem{theorem}{Theorem}

\title{A Research Paper Title}
\author{First Author\thanks{University, \texttt{email@example.com}} \and Second Author}
\date{}

\begin{document}
\maketitle

\begin{abstract}
State the problem, the approach, and the main result in a few sentences.
\end{abstract}

\section{Introduction}
Prior work~\cite{knuth1984} introduced the typesetting system we build on.

\section{Method}
\begin{theorem}
For every $n \ge 1$, $\sum_{k=1}^{n} k = \frac{n(n+1)}{2}$.
\end{theorem}
\begin{proof}
By induction on $n$.
\end{proof}

\section{Results}
\begin{table}[h]
  \centering
  \begin{tabular}{lrr}
    \toprule
    Method & Accuracy & Time (s) \\
    \midrule
    Baseline & 0.81 & 12.4 \\
    Ours     & \textbf{0.89} & 9.7 \\
    \bottomrule
  \end{tabular}
  \caption{Comparison of methods.}
\end{table}

\section{Conclusion}
Summarize the contribution.

\bibliographystyle{plainnat}
\bibliography{references}
\end{document}
`,
  'references.bib': String.raw`@book{knuth1984,
  author    = {Donald E. Knuth},
  title     = {The {\TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}
`,
};

const cv = String.raw`\documentclass[10.5pt,a4paper]{article}
\usepackage[margin=1.6cm]{geometry}
\usepackage[hidelinks]{hyperref}
\usepackage{enumitem}
\usepackage{titlesec}
\usepackage{xcolor}

\definecolor{accent}{HTML}{14532D}
\pagestyle{empty}
\setlength{\parindent}{0pt}
\titleformat{\section}{\large\bfseries\color{accent}}{}{0pt}{}[\vspace{-0.6em}\textcolor{accent}{\rule{\linewidth}{0.6pt}}]
\titlespacing{\section}{0pt}{1.1em}{0.6em}
\setlist[itemize]{leftmargin=1.2em, itemsep=1pt, topsep=2pt}

\newcommand{\entry}[4]{\textbf{#1} \hfill #2\\ \textit{#3} \hfill \textit{#4}\par\smallskip}

\begin{document}

{\Huge\bfseries Your Name}\par\smallskip
Product Designer \textbullet{} Dhaka, Bangladesh\par
\href{mailto:you@example.com}{you@example.com} \textbullet{}
\href{https://example.com}{example.com} \textbullet{} +880 1XXX-XXXXXX

\section{Summary}
Designer with 5+ years of experience shipping web and mobile products.
Focused on clear interfaces, design systems and fast prototyping.

\section{Experience}
\entry{Senior Product Designer}{2023 -- Present}{Company Name}{Remote}
\begin{itemize}
  \item Led the redesign of the onboarding flow, lifting activation by 18\%.
  \item Built a component library used by 4 product teams.
\end{itemize}

\entry{UI/UX Designer}{2020 -- 2023}{Studio Name}{Dhaka}
\begin{itemize}
  \item Designed 30+ client websites from wireframe to launch.
\end{itemize}

\section{Education}
\entry{B.Sc. in Computer Science}{2016 -- 2020}{University Name}{Dhaka}

\section{Skills}
\textbf{Design:} Figma, prototyping, design systems, motion\\
\textbf{Code:} HTML, CSS, JavaScript, \LaTeX

\end{document}
`;

const thesis = {
  'main.tex': String.raw`\documentclass[12pt,a4paper,oneside]{report}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}
\usepackage{setspace}
\usepackage{hyperref}
\onehalfspacing

\begin{document}

\begin{titlepage}
  \centering
  \vspace*{3cm}
  {\Huge\bfseries Thesis Title\par}
  \vspace{1.5cm}
  {\Large Your Name\par}
  \vspace{1cm}
  A thesis submitted for the degree of\\ \textit{Master of Science}\par
  \vfill
  {\large Department Name\\ University Name\\ \the\year\par}
\end{titlepage}

\begin{abstract}
Write your abstract here.
\end{abstract}

\tableofcontents

\include{chapters/introduction}
\include{chapters/method}

\end{document}
`,
  'chapters/introduction.tex': String.raw`\chapter{Introduction}
\section{Background}
Each chapter lives in its own file inside the \texttt{chapters} folder.

\section{Objectives}
\begin{enumerate}
  \item First objective.
  \item Second objective.
\end{enumerate}
`,
  'chapters/method.tex': String.raw`\chapter{Methodology}
Describe your approach here. Equations are numbered by chapter:
\begin{equation}
  f(x) = \sum_{n=0}^{\infty} \frac{f^{(n)}(a)}{n!}(x-a)^n
\end{equation}
`,
};

const slides = String.raw`\documentclass{beamer}
\usetheme{Madrid}
\usecolortheme{beaver}

\title{Presentation Title}
\subtitle{A short subtitle}
\author{Your Name}
\institute{Organisation}
\date{\today}

\begin{document}

\frame{\titlepage}

\begin{frame}{Outline}
  \tableofcontents
\end{frame}

\section{Introduction}
\begin{frame}{Why this matters}
  \begin{itemize}
    \item<1-> First point
    \item<2-> Second point appears on click
    \item<3-> Third point
  \end{itemize}
\end{frame}

\section{Results}
\begin{frame}{An equation}
  \begin{block}{Euler's identity}
    \[ e^{i\pi} + 1 = 0 \]
  \end{block}
\end{frame}

\begin{frame}
  \centering \Huge Thank you!
\end{frame}

\end{document}
`;

const letter = String.raw`\documentclass[11pt]{letter}
\usepackage[margin=2.5cm]{geometry}
\signature{Your Name}
\address{House 12, Road 3\\ Dhaka 1207\\ Bangladesh}

\begin{document}
\begin{letter}{Hiring Manager\\ Company Name\\ City}

\opening{Dear Hiring Manager,}

I am writing to apply for the position of \textbf{Product Designer}. Over the
past five years I have designed and shipped products used by thousands of people.

I would welcome the chance to talk about how I can help your team.

\closing{Sincerely,}

\end{letter}
\end{document}
`;

const homework = String.raw`\documentclass[11pt]{article}
\usepackage[margin=2cm]{geometry}
\usepackage{amsmath, amssymb, amsthm}
\usepackage{enumitem}

\newenvironment{problem}[1]{\par\medskip\noindent\textbf{Problem #1.}\ }{\par}
\renewcommand{\qedsymbol}{$\blacksquare$}

\title{Assignment 1}
\author{Your Name \\ Course Code}
\date{\today}

\begin{document}
\maketitle

\begin{problem}{1}
Show that $\sqrt{2}$ is irrational.
\end{problem}
\begin{proof}
Suppose $\sqrt{2} = p/q$ in lowest terms. Then $p^2 = 2q^2$, so $p$ is even \dots
\end{proof}

\begin{problem}{2}
Compute $\displaystyle\lim_{x\to 0} \frac{\sin x}{x}$.
\end{problem}
\textbf{Solution.} By L'H\^opital's rule the limit equals $\cos 0 = 1$.

\end{document}
`;

const blank = String.raw`\documentclass{article}

\begin{document}

\end{document}
`;

export const TEMPLATES = [
  { id: 'article', name: 'Article', description: 'Simple document with sections and math', files: { 'main.tex': article } },
  { id: 'paper', name: 'Research paper', description: 'Theorems, tables and a bibliography', files: paper },
  { id: 'cv', name: 'CV / Resume', description: 'Clean one-page resume', files: { 'main.tex': cv } },
  { id: 'thesis', name: 'Thesis / Report', description: 'Title page and chapters in separate files', files: thesis },
  { id: 'slides', name: 'Presentation', description: 'Beamer slides', files: { 'main.tex': slides } },
  { id: 'letter', name: 'Letter', description: 'Formal or cover letter', files: { 'main.tex': letter } },
  { id: 'homework', name: 'Homework', description: 'Problems and proofs', files: { 'main.tex': homework } },
  { id: 'blank', name: 'Blank', description: 'Empty document', files: { 'main.tex': blank } },
];
