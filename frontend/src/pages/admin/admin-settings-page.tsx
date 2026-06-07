import { useState, useEffect, useMemo, useRef } from "react"
import { useCompanySettings, useUpdateCompanySettings } from "@/hooks/use-admin"
import Card from "@/components/ui/card"
import Button from "@/components/ui/button"
import Spinner from "@/components/ui/spinner"

function fmt(h: number) {
  return `${String(h).padStart(2, "0")}:00`
}

const ALL_TIMEZONES: string[] = [
  "UTC",
  // Africa
  "Africa/Abidjan","Africa/Accra","Africa/Addis_Ababa","Africa/Algiers","Africa/Asmara",
  "Africa/Bamako","Africa/Bangui","Africa/Banjul","Africa/Bissau","Africa/Blantyre",
  "Africa/Brazzaville","Africa/Bujumbura","Africa/Cairo","Africa/Casablanca","Africa/Ceuta",
  "Africa/Conakry","Africa/Dakar","Africa/Dar_es_Salaam","Africa/Djibouti","Africa/Douala",
  "Africa/El_Aaiun","Africa/Freetown","Africa/Gaborone","Africa/Harare","Africa/Johannesburg",
  "Africa/Juba","Africa/Kampala","Africa/Khartoum","Africa/Kigali","Africa/Kinshasa",
  "Africa/Lagos","Africa/Libreville","Africa/Lome","Africa/Luanda","Africa/Lubumbashi",
  "Africa/Lusaka","Africa/Malabo","Africa/Maputo","Africa/Maseru","Africa/Mbabane",
  "Africa/Mogadishu","Africa/Monrovia","Africa/Nairobi","Africa/Ndjamena","Africa/Niamey",
  "Africa/Nouakchott","Africa/Ouagadougou","Africa/Porto-Novo","Africa/Sao_Tome",
  "Africa/Tripoli","Africa/Tunis","Africa/Windhoek",
  // America
  "America/Adak","America/Anchorage","America/Anguilla","America/Antigua","America/Araguaina",
  "America/Argentina/Buenos_Aires","America/Argentina/Catamarca","America/Argentina/Cordoba",
  "America/Argentina/Jujuy","America/Argentina/La_Rioja","America/Argentina/Mendoza",
  "America/Argentina/Rio_Gallegos","America/Argentina/Salta","America/Argentina/San_Juan",
  "America/Argentina/San_Luis","America/Argentina/Tucuman","America/Argentina/Ushuaia",
  "America/Aruba","America/Asuncion","America/Atikokan","America/Bahia",
  "America/Bahia_Banderas","America/Barbados","America/Belem","America/Belize",
  "America/Blanc-Sablon","America/Boa_Vista","America/Bogota","America/Boise",
  "America/Cambridge_Bay","America/Campo_Grande","America/Cancun","America/Caracas",
  "America/Cayenne","America/Cayman","America/Chicago","America/Chihuahua",
  "America/Costa_Rica","America/Creston","America/Cuiaba","America/Curacao",
  "America/Danmarkshavn","America/Dawson","America/Dawson_Creek","America/Denver",
  "America/Detroit","America/Dominica","America/Edmonton","America/Eirunepe",
  "America/El_Salvador","America/Fortaleza","America/Glace_Bay","America/Goose_Bay",
  "America/Grand_Turk","America/Grenada","America/Guadeloupe","America/Guatemala",
  "America/Guayaquil","America/Guyana","America/Halifax","America/Havana",
  "America/Hermosillo","America/Indiana/Indianapolis","America/Indiana/Knox",
  "America/Indiana/Marengo","America/Indiana/Petersburg","America/Indiana/Tell_City",
  "America/Indiana/Vevay","America/Indiana/Vincennes","America/Indiana/Winamac",
  "America/Inuvik","America/Iqaluit","America/Jamaica","America/Juneau",
  "America/Kentucky/Louisville","America/Kentucky/Monticello","America/Kralendijk",
  "America/La_Paz","America/Lima","America/Los_Angeles","America/Lower_Princes",
  "America/Maceio","America/Managua","America/Manaus","America/Marigot",
  "America/Martinique","America/Matamoros","America/Mazatlan","America/Menominee",
  "America/Merida","America/Metlakatla","America/Mexico_City","America/Miquelon",
  "America/Moncton","America/Monterrey","America/Montevideo","America/Montserrat",
  "America/Nassau","America/New_York","America/Nipigon","America/Nome",
  "America/Noronha","America/North_Dakota/Beulah","America/North_Dakota/Center",
  "America/North_Dakota/New_Salem","America/Nuuk","America/Ojinaga","America/Panama",
  "America/Pangnirtung","America/Paramaribo","America/Phoenix","America/Port-au-Prince",
  "America/Port_of_Spain","America/Porto_Velho","America/Puerto_Rico",
  "America/Punta_Arenas","America/Rainy_River","America/Rankin_Inlet","America/Recife",
  "America/Regina","America/Resolute","America/Rio_Branco","America/Santa_Isabel",
  "America/Santarem","America/Santiago","America/Santo_Domingo","America/Sao_Paulo",
  "America/Scoresbysund","America/Sitka","America/St_Barthelemy","America/St_Johns",
  "America/St_Kitts","America/St_Lucia","America/St_Thomas","America/St_Vincent",
  "America/Swift_Current","America/Tegucigalpa","America/Thule","America/Thunder_Bay",
  "America/Tijuana","America/Toronto","America/Tortola","America/Vancouver",
  "America/Whitehorse","America/Winnipeg","America/Yakutat","America/Yellowknife",
  // Antarctica
  "Antarctica/Casey","Antarctica/Davis","Antarctica/DumontDUrville","Antarctica/Macquarie",
  "Antarctica/Mawson","Antarctica/McMurdo","Antarctica/Palmer","Antarctica/Rothera",
  "Antarctica/Syowa","Antarctica/Troll","Antarctica/Vostok",
  // Arctic
  "Arctic/Longyearbyen",
  // Asia
  "Asia/Aden","Asia/Almaty","Asia/Amman","Asia/Anadyr","Asia/Aqtau","Asia/Aqtobe",
  "Asia/Ashgabat","Asia/Atyrau","Asia/Baghdad","Asia/Bahrain","Asia/Baku","Asia/Bangkok",
  "Asia/Barnaul","Asia/Beirut","Asia/Bishkek","Asia/Brunei","Asia/Chita","Asia/Choibalsan",
  "Asia/Colombo","Asia/Damascus","Asia/Dhaka","Asia/Dili","Asia/Dubai","Asia/Dushanbe",
  "Asia/Famagusta","Asia/Gaza","Asia/Hebron","Asia/Ho_Chi_Minh","Asia/Hong_Kong",
  "Asia/Hovd","Asia/Irkutsk","Asia/Jakarta","Asia/Jayapura","Asia/Jerusalem",
  "Asia/Kabul","Asia/Kamchatka","Asia/Karachi","Asia/Kathmandu","Asia/Khandyga",
  "Asia/Kolkata","Asia/Krasnoyarsk","Asia/Kuala_Lumpur","Asia/Kuching","Asia/Kuwait",
  "Asia/Macau","Asia/Magadan","Asia/Makassar","Asia/Manila","Asia/Muscat","Asia/Nicosia",
  "Asia/Novokuznetsk","Asia/Novosibirsk","Asia/Omsk","Asia/Oral","Asia/Phnom_Penh",
  "Asia/Pontianak","Asia/Pyongyang","Asia/Qatar","Asia/Qostanay","Asia/Qyzylorda",
  "Asia/Riyadh","Asia/Sakhalin","Asia/Samarkand","Asia/Seoul","Asia/Shanghai",
  "Asia/Singapore","Asia/Srednekolymsk","Asia/Taipei","Asia/Tashkent","Asia/Tbilisi",
  "Asia/Tehran","Asia/Thimphu","Asia/Tokyo","Asia/Tomsk","Asia/Ulaanbaatar",
  "Asia/Urumqi","Asia/Ust-Nera","Asia/Vientiane","Asia/Vladivostok","Asia/Yakutsk",
  "Asia/Yangon","Asia/Yekaterinburg","Asia/Yerevan",
  // Atlantic
  "Atlantic/Azores","Atlantic/Bermuda","Atlantic/Canary","Atlantic/Cape_Verde",
  "Atlantic/Faroe","Atlantic/Madeira","Atlantic/Reykjavik","Atlantic/South_Georgia",
  "Atlantic/St_Helena","Atlantic/Stanley",
  // Australia
  "Australia/Adelaide","Australia/Brisbane","Australia/Broken_Hill","Australia/Darwin",
  "Australia/Eucla","Australia/Hobart","Australia/Lindeman","Australia/Lord_Howe",
  "Australia/Melbourne","Australia/Perth","Australia/Sydney",
  // Europe
  "Europe/Amsterdam","Europe/Andorra","Europe/Astrakhan","Europe/Athens","Europe/Belgrade",
  "Europe/Berlin","Europe/Bratislava","Europe/Brussels","Europe/Bucharest","Europe/Budapest",
  "Europe/Busingen","Europe/Chisinau","Europe/Copenhagen","Europe/Dublin","Europe/Gibraltar",
  "Europe/Guernsey","Europe/Helsinki","Europe/Isle_of_Man","Europe/Istanbul","Europe/Jersey",
  "Europe/Kaliningrad","Europe/Kiev","Europe/Kirov","Europe/Lisbon","Europe/Ljubljana",
  "Europe/London","Europe/Luxembourg","Europe/Madrid","Europe/Malta","Europe/Mariehamn",
  "Europe/Minsk","Europe/Monaco","Europe/Moscow","Europe/Nicosia","Europe/Oslo",
  "Europe/Paris","Europe/Podgorica","Europe/Prague","Europe/Riga","Europe/Rome",
  "Europe/Samara","Europe/San_Marino","Europe/Sarajevo","Europe/Saratov",
  "Europe/Simferopol","Europe/Skopje","Europe/Sofia","Europe/Stockholm","Europe/Tallinn",
  "Europe/Tirane","Europe/Ulyanovsk","Europe/Uzhgorod","Europe/Vaduz","Europe/Vatican",
  "Europe/Vienna","Europe/Vilnius","Europe/Volgograd","Europe/Warsaw","Europe/Zagreb",
  "Europe/Zaporozhye","Europe/Zurich",
  // Indian
  "Indian/Antananarivo","Indian/Chagos","Indian/Christmas","Indian/Cocos","Indian/Comoro",
  "Indian/Kerguelen","Indian/Mahe","Indian/Maldives","Indian/Mauritius","Indian/Mayotte",
  "Indian/Reunion",
  // Pacific
  "Pacific/Apia","Pacific/Auckland","Pacific/Bougainville","Pacific/Chatham","Pacific/Chuuk",
  "Pacific/Easter","Pacific/Efate","Pacific/Enderbury","Pacific/Fakaofo","Pacific/Fiji",
  "Pacific/Funafuti","Pacific/Galapagos","Pacific/Gambier","Pacific/Guadalcanal",
  "Pacific/Guam","Pacific/Honolulu","Pacific/Kiritimati","Pacific/Kosrae","Pacific/Kwajalein",
  "Pacific/Majuro","Pacific/Marquesas","Pacific/Midway","Pacific/Nauru","Pacific/Niue",
  "Pacific/Norfolk","Pacific/Noumea","Pacific/Pago_Pago","Pacific/Palau","Pacific/Pitcairn",
  "Pacific/Pohnpei","Pacific/Port_Moresby","Pacific/Rarotonga","Pacific/Saipan",
  "Pacific/Tahiti","Pacific/Tarawa","Pacific/Tongatapu","Pacific/Wake","Pacific/Wallis",
]

interface TimezoneSelectProps {
  value: string
  onChange: (tz: string) => void
}

function TimezoneSelect({ value, onChange }: TimezoneSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    if (!query) return ALL_TIMEZONES
    const q = query.toLowerCase()
    return ALL_TIMEZONES.filter(tz => tz.toLowerCase().includes(q))
  }, [query])

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery("")
      }
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [])

  function handleSelect(tz: string) {
    onChange(tz)
    setOpen(false)
    setQuery("")
    inputRef.current?.blur()
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex items-center border rounded-lg bg-white overflow-hidden transition-shadow ${
          open ? "border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]" : "border-gray-200"
        }`}
      >
        <input
          ref={inputRef}
          type="text"
          className="flex-1 px-3 py-2 text-sm outline-none bg-transparent"
          placeholder="Search timezones…"
          value={open ? query : value}
          onFocus={() => { setOpen(true); setQuery("") }}
          onChange={e => setQuery(e.target.value)}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => { setOpen(o => !o); setQuery(""); inputRef.current?.focus() }}
          className="px-2 text-gray-400 hover:text-gray-600"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points={open ? "18 15 12 9 6 15" : "6 9 12 15 18 9"} />
          </svg>
        </button>
      </div>

      {open && (
        <ul className="absolute z-50 mt-1 w-full max-h-52 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg text-sm">
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-gray-400">No results</li>
          ) : (
            filtered.map(tz => (
              <li
                key={tz}
                onMouseDown={() => handleSelect(tz)}
                className={`px-3 py-2 cursor-pointer select-none ${
                  tz === value
                    ? "bg-[var(--accent-tint)] text-[var(--accent-primary)] font-medium"
                    : "hover:bg-gray-50 text-gray-700"
                }`}
              >
                {tz}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export default function AdminSettingsPage() {
  const { data: settings, isLoading } = useCompanySettings()
  const update = useUpdateCompanySettings()
  const [startHour, setStartHour] = useState(9)
  const [endHour, setEndHour] = useState(17)
  const [timezone, setTimezone] = useState("UTC")
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (settings) {
      setStartHour(settings.workStartHour)
      setEndHour(settings.workEndHour)
      setTimezone(settings.timezone ?? "UTC")
    }
  }, [settings])

  const valid = Number.isInteger(startHour) && Number.isInteger(endHour) && endHour >= startHour + 4
  const midHour = startHour + 4

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid) return
    update.mutate({ workStartHour: startHour, workEndHour: endHour, timezone }, {
      onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000) },
    })
  }

  return (
    <div className="space-y-5 max-w-lg">
      <h1 className="text-2xl font-bold text-[#1a1814]">Settings</h1>
      <Card>
        <h2 className="font-semibold text-gray-900 mb-4">Work Hours</h2>
        {isLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Company Timezone</label>
              <TimezoneSelect value={timezone} onChange={setTimezone} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Start time</label>
                <div className="flex items-center gap-1">
                  <input
                    type="number" min={0} max={22} value={startHour}
                    onChange={e => setStartHour(parseInt(e.target.value) || 0)}
                    className="w-16 border border-gray-200 rounded-lg px-2 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                  <span className="text-gray-400 text-sm">:00</span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">End time</label>
                <div className="flex items-center gap-1">
                  <input
                    type="number" min={1} max={23} value={endHour}
                    onChange={e => setEndHour(parseInt(e.target.value) || 0)}
                    className="w-16 border border-gray-200 rounded-lg px-2 py-2 text-sm text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                  <span className="text-gray-400 text-sm">:00</span>
                </div>
              </div>
            </div>

            {valid ? (
              <p className="text-sm text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                First half: <strong>{fmt(startHour)}–{fmt(midHour)}</strong>
                &nbsp;·&nbsp;
                Second half: <strong>{fmt(midHour)}–{fmt(endHour)}</strong>
                &nbsp;· {timezone}
              </p>
            ) : (
              <p className="text-sm text-red-500">Work day must be at least 4 hours (start + 4 ≤ end).</p>
            )}

            {update.isError && (
              <p className="text-sm text-red-600">{(update.error as Error).message}</p>
            )}

            <Button type="submit" variant="primary" size="md" disabled={!valid || update.isPending}>
              {update.isPending ? <><Spinner size="sm" /> Saving…</> : saved ? "Saved!" : "Save"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
