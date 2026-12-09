"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  Brain,
  Building2,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Dumbbell,
  FileText,
  Heart,
  Layers,
  LayoutDashboard,
  MapPin,
  Medal,
  MessageSquare,
  Palette,
  Settings2,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  UserRound,
  Users,
  Users2,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useTerm } from "@/lib/i18n-terms";
import { InquiryForm } from "@/components/app/help/inquiry-form";

interface Step {
  title: string;
  description: string;
  icon: React.ElementType;
}

function StepList({ steps }: { steps: Step[] }) {
  const term = useTerm();
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li
          key={step.title}
          className="flex gap-4 rounded-2xl border border-[#050505]/10 bg-white p-4 dark:border-white/10 dark:bg-[#10100e]"
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/15 text-[13px] font-black text-brand">
            {i + 1}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <step.icon
                className="size-4 shrink-0 text-foreground/60"
                strokeWidth={1.8}
              />
              <p className="text-sm font-black text-foreground">{term(step.title)}</p>
            </div>
            <p className="mt-1 text-sm leading-6 text-foreground/66">
              {term(step.description)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Vídeo vertical de la guía rápida (con música; solo se descarga al darle a play). */
function GuideVideo({
  src,
  poster,
  title,
}: {
  src: string;
  poster: string;
  title: string;
}) {
  return (
    <figure className="mb-4 flex flex-col items-center gap-2 sm:flex-row sm:items-center sm:gap-6">
      <video
        controls
        playsInline
        preload="none"
        poster={poster}
        aria-label={title}
        className="aspect-[9/16] w-full max-w-[300px] rounded-2xl border border-[#050505]/10 bg-[#050505] dark:border-white/10"
      >
        <source src={src} type="video/mp4" />
      </video>
      <figcaption className="text-center text-sm leading-6 text-foreground/66 sm:text-left">
        <span className="block font-black text-foreground">
          La guía en un minuto
        </span>
        Mira el vídeo o sigue los pasos de abajo.
      </figcaption>
    </figure>
  );
}

interface Section {
  title: string;
  icon: React.ElementType;
  items: string[];
  open?: boolean;
}

function SectionList({ sections }: { sections: Section[] }) {
  const term = useTerm();
  return (
    <div className="space-y-3">
      {sections.map((section) => (
        <details
          key={section.title}
          open={section.open}
          className="group rounded-2xl border border-[#050505]/10 bg-white dark:border-white/10 dark:bg-[#10100e]"
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 select-none">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand">
              <section.icon className="size-4" strokeWidth={1.8} />
            </span>
            <span className="flex-1 text-sm font-black text-foreground">
              {term(section.title)}
            </span>
            <span className="text-foreground/60 transition-transform group-open:rotate-90">
              ›
            </span>
          </summary>
          <ul className="space-y-2 px-4 pb-4 pl-[3.25rem]">
            {section.items.map((item, i) => (
              <li
                key={i}
                className="list-disc text-sm leading-6 text-foreground/66 marker:text-brand"
              >
                {term(item)}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

const coachSteps: Step[] = [
  {
    title: "Regístrate como monitor",
    description:
      "Al crear tu cuenta elige «Como monitor». Si ya trabajas en un club, después podrás aceptar su invitación desde Mi club.",
    icon: UserRound,
  },
  {
    title: "Explora ejercicios y clases",
    description:
      "Al empezar no tendrás ejercicios ni clases propios: explora la biblioteca de Ejercicios y Clases, con contenido de tenis ya preparado. Cada ejercicio y cada clase llevan etiquetas variadas (nivel, golpe, objetivo, aspecto del juego, duración…) para que encuentres justo lo que buscas.",
    icon: Dumbbell,
  },
  {
    title: "Añádelos a tu espacio y edítalos",
    description:
      "Los ejercicios y las clases de la biblioteca son públicos y no se pueden modificar. Si quieres adaptarlos, cópialos a tu espacio con el botón «Copiar a…» de su ficha: la copia es tuya y puedes editarla. También puedes crear los tuyos desde cero.",
    icon: Layers,
  },
  {
    title: "Clase o sesión: ¿en qué se diferencian?",
    description:
      "Una clase es una plantilla reutilizable: ejercicios ya ordenados en bloques, que puedes usar tal cual o editar. Una sesión es esa clase puesta en práctica: programada para un día, una hora y un grupo o alumnos concretos, con su asistencia y su historial.",
    icon: ClipboardList,
  },
  {
    title: "Da de alta a tus alumnos",
    description:
      "En Alumnos registra sus fichas (puedes guardar enlaces a vídeos de sus partidos). Si entrenas a varios a la vez, crea un Grupo con sus días y su hora de inicio y de fin.",
    icon: Users,
  },
  {
    title: "Crea tu primera sesión",
    description:
      "Desde Sesiones → Nueva sesión. Paso 1: para quién (un grupo, uno o varios alumnos o un alumno nuevo), cuándo, y en qué pista y lugar. Paso 2: cómo montarla — que la diseñe Ten Planner, elegir una clase del catálogo, reutilizar una sesión pasada o crearla desde cero.",
    icon: ClipboardList,
  },
  {
    title: "Usa dos pistas si lo necesitas",
    description:
      "Puedes repartir los ejercicios entre dos pistas, indicar quién dirige cada una, hacer que dos grupos roten de pista o que cada alumno pase por turnos. La sesión ocupa las dos pistas en Reservas.",
    icon: Layers,
  },
  {
    title: "Nombre y repetición",
    description:
      "El nombre sale solo (AAMMDD_Grupo, o AAMMDD_SG si no hay grupo) y puedes cambiarlo. Si la sesión se repite cada semana, márcala como recurrente y elige hasta qué fecha del curso quieres generarla.",
    icon: CalendarDays,
  },
  {
    title: "Da la clase y pasa asistencia",
    description:
      "Abre la sesión en modo Ejecutar para seguirla con cronómetro por sus 3 fases (Inicial, Principal y Final). Al terminar, registra la asistencia y cómo fue: todo queda en el historial de cada alumno.",
    icon: CalendarCheck,
  },
  {
    title: "Guarda tus favoritos y crea listas",
    description:
      "Puedes marcar favoritos y crear listas de ejercicios, de clases y de sesiones. Las sesiones que más repites las guardas en Listas, dentro del menú de Sesiones, para no volver a montarlas desde cero.",
    icon: Heart,
  },
  {
    title: "Informes y mensajes",
    description:
      "Desde la ficha de cada alumno generas un informe en PDF del periodo que elijas. En Mensajes te comunicas con tu club y con tus alumnos.",
    icon: FileText,
  },
  {
    title: "Calendario, Lugares y Reservas",
    description:
      "El Calendario muestra tus sesiones y los torneos que usan pistas. En Lugares guardas las pistas o instalaciones donde entrenas, y en Reservas de pistas ves su ocupación por día, semana, mes o año.",
    icon: MapPin,
  },
  {
    title: "Organiza un torneo",
    description:
      "En Torneos creas un torneo individual o de dobles, por eliminatoria o liguilla; compartes el enlace de inscripción, descargas el cartel en PDF y anotas los resultados. Los jugadores sin cuenta pueden apuntarse por el enlace.",
    icon: Trophy,
  },
  {
    title: "Si trabajas en un club",
    description:
      "Acepta la invitación del club desde Mi club. Después cambias de modo con el selector (barra superior en el móvil, barra lateral en el ordenador): en Modo club entras en el entorno compartido del club (Ejercicios club, Clases club, Sesiones club y sus pistas) y en Modo particular, en tu espacio particular.",
    icon: Building2,
  },
];

const playerSteps: Step[] = [
  {
    title: "Regístrate como jugador",
    description:
      "Al crear tu cuenta eliges «Como jugador» y confirmas tu edad. Si eres menor, tu familia crea la cuenta («Registrar como familia») y gestiona tu perfil.",
    icon: UserRound,
  },
  {
    title: "Explora ejercicios y clases",
    description:
      "En Ejercicios y Clases tienes la biblioteca de tenis de Ten Planner. Cada ejercicio y cada clase llevan etiquetas variadas (nivel, golpe, objetivo, aspecto del juego…) para que encuentres lo que buscas. Si quieres guardar los tuyos, usa Mis recursos.",
    icon: Dumbbell,
  },
  {
    title: "Clase o sesión: ¿en qué se diferencian?",
    description:
      "Una clase es un plan modelo (ejercicios ordenados en bloques) que puedes consultar en la biblioteca. Una sesión es una clase concreta que tu club o tu monitor ha programado para un día y un grupo; las ves en Mis sesiones cuando estás vinculado.",
    icon: ClipboardList,
  },
  {
    title: "Vincúlate a tu club o monitor",
    description:
      "Cuando tu club o tu monitor te vincula como alumno (por invitación a tu correo), se activan Mis sesiones, Mensajes, Informes y, según el caso, Mi club o Mi monitor.",
    icon: Building2,
  },
  {
    title: "Consulta tu calendario y tus tareas",
    description:
      "El Calendario reúne tus sesiones, los festivos, los eventos del club y tus torneos. Con Mis tareas apuntas lo que tienes que hacer; las que tienen fecha salen en el calendario y solo tú las ves.",
    icon: CalendarDays,
  },
  {
    title: "Apúntate a torneos",
    description:
      "En Torneos ves aquellos en los que estás inscrito (próximos y jugados) y los abiertos para tu categoría en tu club. Los torneos los crean los monitores y los clubes, no los jugadores.",
    icon: Trophy,
  },
  {
    title: "Registra tus partidos",
    description:
      "En Mis partidos anotas cada partido como Torneo federado, Torneo no federado o Entrenamiento, con su ronda y su resultado.",
    icon: Swords,
  },
  {
    title: "Perfil y palmarés público",
    description:
      "Tu perfil público es opcional: solo existe si lo activas, nunca para menores, y no muestra tu fecha de nacimiento (solo tu categoría). En el palmarés solo salen los partidos que tú marques como públicos.",
    icon: Medal,
  },
];

const adminSteps: Step[] = [
  {
    title: "Entra al Panel de administración",
    description:
      "Solo visible si tu cuenta tiene permisos de administrador: aparece como un botón al pie del menú (barra lateral en el ordenador; menú de la barra superior en el móvil).",
    icon: ShieldCheck,
  },
  {
    title: "Usuarios",
    description:
      "Gestiona altas, roles y permisos de las cuentas de la plataforma.",
    icon: Users,
  },
  {
    title: "Contenido",
    description:
      "Revisa y modera los ejercicios y clases de la biblioteca pública, incluido el contenido aportado por clubs.",
    icon: LayoutDashboard,
  },
  {
    title: "Ajustes",
    description:
      "Activa o desactiva funciones para toda la plataforma: creación de sesiones, calendario, grupos, Asistente Planner, etc.",
    icon: Settings2,
  },
  {
    title: "Marca y Landing",
    description:
      "Personaliza el nombre y la identidad visual de la app, y edita el contenido de la página pública.",
    icon: Palette,
  },
];

const clubSteps: Step[] = [
  {
    title: "Completa los datos de tu club",
    description:
      "Al registrarte «Como club» tu club ya queda creado. En Mi club rellenas los datos del club y los de la persona responsable, y puedes invitar por email a los monitores que forman parte de él.",
    icon: Users2,
  },
  {
    title: "Elige tu modo de trabajo",
    description:
      "Cambias entre el Modo club (ejercicios, clases y sesiones del club) y el Modo gestión (panel, informes, monitores, calendario, alumnos, grupos, reservas y mensajes). En el móvil el selector está en la barra superior; en el ordenador, en la barra lateral. Los monitores del club, en cambio, alternan entre el Modo club (el entorno compartido del club) y el Modo particular (su espacio particular).",
    icon: LayoutDashboard,
  },
  {
    title: "Clase o sesión: ¿en qué se diferencian?",
    description:
      "Una clase es una plantilla reutilizable que el club comparte con sus monitores. Una sesión es una clase programada para un día, un grupo y una pista concretos, que da un monitor. El club ve las clases y sesiones del club en el Modo club.",
    icon: ClipboardList,
  },
  {
    title: "Empieza por el Panel",
    description:
      "El Panel del Modo gestión resume tus próximas tareas, las sesiones de hoy, el tiempo, los últimos mensajes y lo de la semana. El Calendario se filtra por Club, Gestión o Ambos, y las tareas con fecha avisan por correo.",
    icon: CalendarDays,
  },
  {
    title: "Alumnos y grupos del club",
    description:
      "La ficha completa del alumno solo la ve el club, en Modo gestión. El monitor ve únicamente los datos principales (nombre, nacimiento, nivel, grupos y días). En Grupos defines días, hora de inicio y hora de fin.",
    icon: Users,
  },
  {
    title: "Informes y mensajes",
    description:
      "En Informes creas informes personalizados de los alumnos y de la gestión del club. En Mensajes (Modo gestión) el club se comunica con sus monitores y con sus alumnos.",
    icon: FileText,
  },
  {
    title: "Favoritos y listas",
    description:
      "Puedes marcar favoritos y crear listas de ejercicios, de clases y de sesiones del club para tenerlos a mano.",
    icon: Heart,
  },
  {
    title: "Reservas de pistas",
    description:
      "En Reservas de pistas ves la ocupación por día, semana, mes o año. Las sesiones de los monitores y los torneos ocupan sus pistas, y tus clientes pueden reservar por enlace.",
    icon: MapPin,
  },
  {
    title: "Torneos del club",
    description:
      "Crea torneos públicos o privados (solo para jugadores del club), con orden de juego por día, hora y pista. Al crearlos se avisa si chocan con sesiones ya programadas. Los datos de contacto de los inscritos solo los ve el administrador del club.",
    icon: Trophy,
  },
  {
    title: "Aporta contenido a la biblioteca",
    description:
      "Ten Planner tiene un repositorio gratuito y abierto de ejercicios y clases, al alcance de cualquier usuario, con etiquetas variadas (nivel, golpe, objetivo, aspecto del juego…) para encontrar lo que se busca. Tu club puede aportar contenido a esa biblioteca y, a cambio, su nombre aparece en la ficha del ejercicio o de la clase que proponga. No es un marketplace: no hay cobros.",
    icon: Sparkles,
  },
];

const coachSections: Section[] = [
  {
    title: "Primeros pasos",
    icon: Sparkles,
    open: true,
    items: [
      "Ten Planner es un planificador de tenis para monitores, clubes y jugadores. Al entrar aterrizas en Inicio, con tus próximas sesiones y accesos directos a lo que más usas.",
      "El menú (barra lateral en el ordenador; en el móvil, el botón de menú de la barra superior) reúne Ejercicios, Clases, Sesiones, Calendario, Torneos, Alumnos, Objetivos, Mensajes, Lugares, Reservas de pistas, Mis recursos, Mi club y Perfil.",
    ],
  },
  {
    title: "Biblioteca: ejercicios y clases",
    icon: Dumbbell,
    items: [
      "La biblioteca es un repositorio gratuito y abierto de ejercicios y clases. Cualquiera puede buscar y filtrar sin cuenta, sin límite; el registro solo se pide después de abrir 20 fichas.",
      "Los ejercicios y las clases de la biblioteca son públicos y no se pueden modificar. Para adaptarlos, cópialos a tu espacio con el botón «Copiar a…» de su ficha: la copia es tuya y puedes editarla.",
      "Ejercicios tiene cuatro vistas: Biblioteca (todo lo disponible — tuyo, de Ten Planner o de tu club), Mis ejercicios (solo los tuyos), Favoritos y Borradores. Desde ahí también creas un ejercicio nuevo.",
      "Clases sigue la misma estructura: Biblioteca, Mis clases, Mis listas (clases guardadas para reutilizar) y Borradores. Una clase agrupa varios ejercicios ya organizados en bloques.",
      "Puedes buscar y filtrar por nivel, golpe, fase, duración y objetivo para encontrar lo que necesitas rápido.",
      "Las clases pueden guardar también el reparto en dos pistas, las rotaciones y los turnos, y se conservan al convertirlas en sesión.",
    ],
  },
  {
    title: "Clase o sesión: ¿en qué se diferencian?",
    icon: ClipboardList,
    items: [
      "Una clase es una plantilla: ejercicios ya organizados en bloques que puedes usar tal cual o editar, y reutilizar las veces que quieras. No tiene fecha ni alumnos.",
      "Una sesión es una clase llevada a la práctica: se programa para un día, una hora, un lugar y un grupo o alumnos concretos, y tiene asistencia e historial.",
      "Flujo habitual: Ejercicios → Clases → Sesiones. Puedes montar una sesión desde una clase, y también convertir una sesión en clase para reutilizarla.",
    ],
  },
  {
    title: "Favoritos y listas",
    icon: Heart,
    items: [
      "Puedes marcar favoritos y crear listas de ejercicios, de clases y de sesiones para tenerlos a mano y volver a usarlos sin buscar de nuevo.",
    ],
  },
  {
    title: "Informes y mensajes",
    icon: FileText,
    items: [
      "Desde la ficha de cada alumno (botón «Informe PDF») generas un informe del periodo que elijas.",
      "En Mensajes te comunicas con tu club y con tus alumnos.",
    ],
  },
  {
    title: "Alumnos y grupos",
    icon: Users,
    items: [
      "En Alumnos das de alta la ficha de cada uno: asistencia, notas y progreso quedan guardados para que la siguiente sesión arranque con contexto. También puedes guardar enlaces a vídeos de sus partidos (YouTube o Drive), con lugar, torneo y fecha.",
      "En Grupos agrupas a los alumnos que entrenan juntos para asignarlos de una vez a una sesión. Al crear un grupo indicas los días y la hora de inicio y de fin; de ahí sale la duración que se propone al montar la sesión.",
      "Los grupos son editables después de creados: puedes añadir o quitar alumnos cuando cambie la composición.",
      "Las familias de tus alumnos menores pueden seguirlos desde su propia cuenta, con calendario, torneos y vídeos.",
    ],
  },
  {
    title: "Crear una sesión",
    icon: ClipboardList,
    open: false,
    items: [
      "Sesiones → Nueva sesión tiene dos pasos. En el Paso 1 eliges para quién es (un grupo, uno o varios alumnos o un alumno nuevo), cuándo es y en qué pista y lugar — con una o dos pistas, cada una con su lugar.",
      "En el Paso 2 eliges cómo montarla: que la diseñe Ten Planner (te propone un plan según el nivel, los objetivos y la duración, y lo ajustas), elegir una clase o ejercicios del catálogo, reutilizar una sesión pasada o crearla desde cero con texto libre. La sesión se organiza en 3 fases: Inicial, Principal y Final.",
      "La barra de tiempo te avisa si te pasas o te faltan minutos, y cada ejercicio muestra su foto o esquema cuando lo tiene.",
      "El nombre puede generarse solo con el código fecha + grupo (AAMMDD_Grupo, p. ej. 260930_Galácticas; AAMMDD_SG si no hay grupo) o escribirlo tú a mano; en cuanto lo editas, deja de actualizarse automático.",
      "Si necesitas una sesión mínima, puedes guardarla como borrador con solo el título y completarla más tarde.",
    ],
  },
  {
    title: "Dos pistas, rotaciones y turnos",
    icon: Layers,
    items: [
      "Con dos pistas, cada una tiene su propio contenido: puedes poner varios ejercicios bajo cada pista, sustituir uno, ordenar, fijar los minutos e indicar quién dirige.",
      "«Los grupos rotan»: dos grupos (A y B) cambian de pista, con los minutos de cada grupo. «Por turnos»: cada alumno pasa X minutos y se calcula el tiempo por alumno.",
      "La duración de un bloque es la de la pista más larga. La sesión ocupa los dos lugares en Reservas, en el calendario de pistas y en los avisos de coincidencia.",
    ],
  },
  {
    title: "Sesiones recurrentes",
    icon: CalendarDays,
    items: [
      "Dentro del paso de configuración puedes activar la repetición: eliges los días de la semana en que se repite y hasta cuándo — una fecha concreta o un número de semanas.",
      "Por defecto, el fin de curso sugerido es el 30 de junio. Se generan todas las sesiones de golpe (hasta 120 de una vez).",
    ],
  },
  {
    title: "Durante y después del entrenamiento",
    icon: CalendarCheck,
    items: [
      "Modo Ejecutar: abre la sesión en pista con un cronómetro (o cuenta atrás) que te guía por las 3 fases de la sesión: Inicial, Principal y Final.",
      "Al terminar registras la asistencia y cómo fue; queda en el historial de la sesión y de cada alumno. Si editas una sesión completada sin cambiar su plan, no se reabre.",
      "En Sesiones puedes filtrar entre Próximas, Pasadas, Canceladas y Borradores.",
      "Listas te deja guardar sesiones como plantillas para repetirlas sin volver a montarlas.",
      "Puedes cancelar una sesión sin eliminarla, para que quede constancia de que no se dio.",
      "Si sales de la edición con cambios sin guardar, la app te avisa antes de perderlos.",
    ],
  },
  {
    title: "Calendario, Lugares y Reservas de pistas",
    icon: MapPin,
    items: [
      "El Calendario te muestra tus sesiones programadas, los festivos y los torneos que usan pistas, de un vistazo.",
      "En Lugares guardas las pistas o instalaciones donde entrenas habitualmente; cada lugar muestra cuántas sesiones y minutos has dado allí.",
      "En Reservas de pistas ves la ocupación por día, semana, mes o año, con tus sesiones y los torneos.",
    ],
  },
  {
    title: "Torneos",
    icon: Trophy,
    items: [
      "En Torneos creas un torneo individual o de dobles, por eliminatoria o liguilla (la liguilla admite hasta 16 jugadores), con cabezas de serie. Puedes añadir alumnos de tu escuela o jugadores externos.",
      "Compartes un enlace de inscripción: cualquiera puede apuntarse, hay lista de espera y se pide el consentimiento. Los torneos pueden ser públicos (cualquiera con el enlace) o privados.",
      "Descargas la ficha y el cartel en PDF, con plantillas de Ten Planner o una imagen propia, y anotas los resultados: el cuadro avanza solo. También puedes añadir noticias y fotos, y agrupar torneos en un circuito con puntos y clasificación.",
      "Sin cuenta puedes probarlo en tenplanner.com/probar-torneos; al registrarte puedes pasar tus torneos de prueba a tu cuenta.",
    ],
  },
  {
    title: "Mis recursos",
    icon: FileText,
    items: [
      "Guarda enlaces, documentos e imágenes que te sirven para tu trabajo como monitor, organizados en Todos y Favoritos.",
    ],
  },
  {
    title: "Si trabajas en un club",
    icon: Building2,
    items: [
      "En Mi club ves a cuál perteneces y aceptas las invitaciones. Cuando aceptas, el club obtiene acceso compartido a tus sesiones, alumnos, grupos y calendario, y tú sigues con tu propio panel.",
      "Con el selector de modo (barra superior en el móvil, barra lateral en el ordenador) eliges dónde trabajas: en Modo club accedes al entorno compartido del club (Ejercicios club, Clases club y Sesiones club); en Modo particular, a tu espacio particular, que solo ves tú.",
      "Al montar una sesión puedes elegir las pistas del club; así aparece en las Reservas del club y se evitan coincidencias. Si no eliges pista, la app te lo avisa.",
      "De los alumnos del club solo ves los datos principales; la ficha completa solo la ve el club, en Modo gestión.",
      "Los datos de contacto de los inscritos en los torneos del club solo los ve el administrador del club.",
    ],
  },
  {
    title: "Perfil",
    icon: Users2,
    items: ["En Perfil editas tus datos personales y tu foto."],
  },
];

const playerSections: Section[] = [
  {
    title: "Primeros pasos",
    icon: Sparkles,
    open: true,
    items: [
      "Al registrarte eliges «Como jugador» y confirmas tu edad (también si entras con Google). Los menores no tienen cuenta propia: la crea su familia con «Registrar como familia».",
      "Al entrar aterrizas en Inicio. Tu menú tiene Ejercicios, Clases, Calendario, Torneos, Mis recursos, Mis partidos, Perfil y Ayuda; Mis sesiones, Mensajes, Informes, Mi club y Mi monitor aparecen cuando estás vinculado.",
    ],
  },
  {
    title: "Ejercicios y clases",
    icon: Dumbbell,
    items: [
      "La biblioteca es un repositorio gratuito y abierto a cualquier usuario. Puedes consultarla sin crear sesiones ni alumnos; el registro solo se pide después de abrir 20 fichas.",
      "Cada ejercicio y cada clase llevan etiquetas variadas (nivel, golpe, objetivo, aspecto del juego…) para que encuentres lo que buscas.",
      "Una clase es un plan modelo (ejercicios organizados en bloques). Una sesión es una clase concreta que tu club o tu monitor programa para un día y un grupo; la ves en Mis sesiones.",
      "En Mis recursos guardas enlaces, documentos e imágenes que te sirvan, organizados en Todos y Favoritos.",
    ],
  },
  {
    title: "Mi club y mi monitor",
    icon: Building2,
    items: [
      "Tu club o tu monitor te vincula como alumno, por invitación a tu correo, y tú la aceptas con ese mismo correo.",
      "Una vez vinculado, Mi club y Mi monitor muestran sus datos, y se activan Mis sesiones, Mensajes e Informes.",
    ],
  },
  {
    title: "Calendario y tareas",
    icon: CalendarDays,
    items: [
      "Mi calendario reúne tus sesiones, los festivos, tus torneos y los eventos del club (menos los de gestión).",
      "Mis tareas son solo tuyas: las apuntas y, si tienen fecha, salen también en el calendario.",
    ],
  },
  {
    title: "Torneos",
    icon: Trophy,
    items: [
      "Ves los torneos en los que estás inscrito (próximos y jugados) y, si tienes club, los abiertos para tu categoría.",
      "Los torneos los crean monitores y clubes; el jugador se inscribe, no los crea.",
    ],
  },
  {
    title: "Mis partidos",
    icon: Swords,
    items: [
      "Registra tus partidos como Torneo federado, Torneo no federado o Entrenamiento, con la ronda, el rival y el resultado.",
      "Cada partido tiene un interruptor para publicarlo en tu palmarés. Por defecto no se publica ninguno.",
    ],
  },
  {
    title: "Perfil y palmarés público",
    icon: Medal,
    items: [
      "En Perfil editas tus datos. El perfil público (tenplanner.com/j/tu-enlace) es opcional: solo existe si lo activas y nunca para menores.",
      "El perfil público no muestra tu fecha de nacimiento, solo tu categoría. En el palmarés salen únicamente los partidos que hayas marcado como públicos, con la ronda, el nombre del rival, el resultado y si fue victoria o derrota.",
    ],
  },
];

const adminSections: Section[] = [
  {
    title: "Entrar al Panel de administración",
    icon: ShieldCheck,
    open: true,
    items: [
      "Solo aparece si tu cuenta tiene permisos de administrador: un botón al pie del menú (barra lateral en el ordenador; menú de la barra superior en el móvil) te lleva a /admin.",
    ],
  },
  {
    title: "Métricas",
    icon: LayoutDashboard,
    items: [
      "Panel inicial del admin con los indicadores generales de uso de la plataforma.",
    ],
  },
  {
    title: "IA (Operaciones IA)",
    icon: Brain,
    items: [
      "Gasto estimado, número de usuarios que usan funciones de IA y peticiones realizadas — te permite controlar el coste del Asistente Planner y otras funciones de IA.",
    ],
  },
  {
    title: "Chats",
    icon: MessageSquare,
    items: [
      "Estadísticas de uso de los chats: chats totales, mensajes totales y usuarios activos.",
    ],
  },
  {
    title: "Usuarios",
    icon: Users,
    items: ["Altas, roles y permisos de las cuentas de la plataforma."],
  },
  {
    title: "Contenido",
    icon: FileText,
    items: [
      "Revisión y moderación de los ejercicios y clases de la biblioteca pública, incluido el contenido aportado por clubs patrocinadores.",
    ],
  },
  {
    title: "Embeddings (Búsqueda semántica)",
    icon: Sparkles,
    items: [
      "Gestiona el índice que permite buscar contenido por significado y no solo por coincidencia exacta de palabras; alimenta la búsqueda y el Asistente Planner.",
    ],
  },
  {
    title: "Landing y Marca",
    icon: Palette,
    items: [
      "Landing: editor de la página pública tenplanner.com.",
      "Marca: nombre de la app e identidad visual que ven todos los usuarios.",
    ],
  },
  {
    title: "Herramientas",
    icon: Wrench,
    items: [
      "Utilidades de mantenimiento: purgar eventos de IA antiguos, purgar borradores inactivos, eliminar chats vacíos, activar sesiones favoritas en bloque y exportar usuarios.",
    ],
  },
  {
    title: "Ajustes de plataforma",
    icon: Settings2,
    items: [
      "Activa o desactiva funciones para todos los usuarios: creación de sesiones, calendario, grupos, creación de ejercicios, Asistente Planner, biblioteca pública de ejercicios, entre otras — además del aviso de mantenimiento que ven todos.",
    ],
  },
  {
    title: "Incidencias",
    icon: ClipboardList,
    items: [
      "Revisa las incidencias que reportan los usuarios de la plataforma.",
    ],
  },
];

const clubSections: Section[] = [
  {
    title: "Completar los datos de tu club",
    icon: Users2,
    open: true,
    items: [
      "Al registrarte «Como club» tu club ya queda creado; desde esa cuenta no se puede crear otro.",
      "En Mi club el club rellena los datos del propio club y los de la persona responsable.",
      "Invitas por email a los monitores que forman parte del club; cada uno conserva su propio panel individual.",
    ],
  },
  {
    title: "Modo club y Modo gestión",
    icon: LayoutDashboard,
    items: [
      "Cambias de modo con el selector: en el móvil está en la barra superior y en el ordenador, en la barra lateral. El Modo club es el contenido del club: Ejercicios, Clases, Sesiones, Objetivos y Mi club.",
      "El Modo gestión es para administrar: Panel, Informes, Monitores, Calendario, Torneos, Alumnos, Grupos, Reservas de pistas y Mensajes. Los Mensajes privados solo están en este modo.",
      "Los monitores del club tienen otro selector: en Modo club acceden al entorno compartido del club y en Modo particular, a su espacio particular.",
    ],
  },
  {
    title: "Panel y calendario",
    icon: CalendarDays,
    items: [
      "El Panel muestra tus dos próximas tareas, las sesiones de hoy, el tiempo (según la dirección del club), los últimos mensajes y las sesiones y eventos de la semana y del mes.",
      "El Calendario se filtra por Club, Gestión o Ambos y admite tareas de gestión con fecha.",
    ],
  },
  {
    title: "Monitores, alumnos y grupos",
    icon: Users,
    items: [
      "En Monitores ves a los monitores del club. Compartís el calendario, los alumnos y los grupos, y cada monitor mantiene su espacio.",
      "La ficha completa de cada alumno solo la ve el club, en Modo gestión, porque contiene datos de clientes. El monitor ve únicamente los datos principales: nombre, fecha de nacimiento, nivel, grupos y días.",
      "En Grupos defines los días y la hora de inicio y de fin de cada grupo.",
    ],
  },
  {
    title: "Reservas de pistas",
    icon: MapPin,
    items: [
      "Reservas de pistas muestra la ocupación por día, semana, mes o año. Las sesiones de los monitores que eligen pistas del club y los torneos ocupan sus pistas.",
      "Los clientes pueden reservar por enlace. Los torneos bloquean las reservas públicas y del club en sus pistas y horas.",
    ],
  },
  {
    title: "Torneos del club",
    icon: Trophy,
    items: [
      "Crea torneos individuales o de dobles, por eliminatoria o liguilla, públicos (cualquiera con el enlace) o privados (solo jugadores del club). Los monitores y el administrador del club pueden gestionarlos.",
      "Puedes asignar pistas y horario de uso, y definir el orden de juego por día, hora y pista. Al crear un torneo, la app te pregunta, sesión por sesión, si cancelas o dejas las que chocan, y avisa al monitor.",
      "Las familias ven los torneos de sus hijos. Los datos de contacto de los inscritos solo los ve el administrador del club.",
      "Puedes agrupar torneos en un circuito con puntos por ronda y una clasificación pública.",
    ],
  },
  {
    title: "Aportar contenido a la biblioteca",
    icon: Sparkles,
    items: [
      "Ten Planner tiene un repositorio gratuito y abierto de ejercicios y clases, al alcance de cualquier usuario. El registro solo se pide después de abrir 20 fichas.",
      "Cada ejercicio y cada clase llevan etiquetas variadas (nivel, golpe, objetivo, aspecto del juego, duración…) para que los monitores encuentren lo que buscan.",
      "Los clubes pueden aportar contenido a esa biblioteca. La ventaja: el nombre del club aparece en la ficha del ejercicio o de la clase propuesta.",
      "No es un marketplace: no hay cobros entre el club y Ten Planner ni con nadie más.",
    ],
  },
  {
    title: "Clase o sesión: ¿en qué se diferencian?",
    icon: ClipboardList,
    items: [
      "Una clase es una plantilla reutilizable (ejercicios organizados en bloques) que el club comparte con sus monitores. No tiene fecha ni alumnos.",
      "Una sesión es una clase programada para un día, una hora, una pista y un grupo concretos, que da un monitor. Las clases y sesiones del club están en el Modo club.",
    ],
  },
  {
    title: "Favoritos y listas",
    icon: Heart,
    items: [
      "Puedes marcar favoritos y crear listas de ejercicios, de clases y de sesiones del club.",
    ],
  },
  {
    title: "Informes y mensajes",
    icon: MessageSquare,
    items: [
      "En Informes creas informes personalizados de los alumnos y de la gestión del club.",
      "En Mensajes (Modo gestión) el club se comunica con sus monitores y con sus alumnos.",
    ],
  },
  {
    title: "Más visibilidad",
    icon: Palette,
    items: [
      "Para aparecer en la landing pública o personalizar la marca, habla con el equipo de administración de Ten Planner.",
    ],
  },
];

export function HelpGuide({
  defaultTab,
  defaultLevel = "quick",
}: {
  defaultTab: string;
  defaultLevel?: "quick" | "full";
}) {
  const tx = useTranslations("ui.s_help_helpguide");
  // La pestaña de administradores ya no se muestra en el centro de ayuda.
  const [tab, setTab] = useState(defaultTab === "admin" ? "coach" : defaultTab);
  const [level, setLevel] = useState<"quick" | "full">(defaultLevel);

  const stepsByTab: Record<string, Step[]> = {
    coach: coachSteps,
    player: playerSteps,
    admin: adminSteps,
    club: clubSteps,
  };
  const sectionsByTab: Record<string, Section[]> = {
    coach: coachSections,
    admin: adminSections,
    player: playerSections,
    club: clubSections,
  };

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-full border border-foreground/12 bg-card/90 p-1">
        <button
          type="button"
          onClick={() => setLevel("quick")}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors",
            level === "quick"
              ? "bg-brand text-brand-foreground"
              : "text-foreground/60 hover:text-foreground"
          )}
        >
          {tx("guiaRapida")}
        </button>
        <button
          type="button"
          onClick={() => setLevel("full")}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors",
            level === "full"
              ? "bg-brand text-brand-foreground"
              : "text-foreground/60 hover:text-foreground"
          )}
        >
          {tx("guiaCompleta")}
        </button>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="items-start">
        <TabsList className="rounded-lg border border-foreground/12 bg-card/90">
          <TabsTrigger value="coach">{tx("monitores")}</TabsTrigger>
          <TabsTrigger value="club">{tx("clubes")}</TabsTrigger>
          <TabsTrigger value="player">{tx("jugadores")}</TabsTrigger>
        </TabsList>

        {(["coach", "club", "player"] as const).map((key) => (
          <TabsContent key={key} value={key} className="mt-4 w-full">
            {level === "quick" ? (
              <>
                {key === "coach" && (
                  <GuideVideo
                    src="/ayuda/guia-rapida-monitores.mp4"
                    poster="/ayuda/guia-rapida-monitores.jpg"
                    title="Vídeo: guía rápida para monitores"
                  />
                )}
                <StepList steps={stepsByTab[key]} />
              </>
            ) : (
              <SectionList sections={sectionsByTab[key]} />
            )}
            <InquiryForm
              audience={
                key === "coach" ? "monitor" : key === "club" ? "club" : "jugador"
              }
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
