import CodeMirror from "@uiw/react-codemirror";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { json } from "@codemirror/lang-json";
import { xml } from "@codemirror/lang-xml";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { useMemo } from "react";
import { useTheme } from "next-themes";

const colors = syntaxHighlighting(
  HighlightStyle.define([
    {
      tag: [tags.propertyName, tags.tagName, tags.attributeName],
      class: "code-property",
    },
    { tag: [tags.string, tags.attributeValue], class: "code-string" },
    { tag: [tags.number, tags.bool, tags.null], class: "code-literal" },
  ]),
);

export default function SourceEditor({
  value,
  language,
  label,
  onChange,
}: {
  value: string;
  language: string;
  label: string;
  onChange?: (s: string) => void;
}) {
  const { resolvedTheme } = useTheme();
  const extensions = useMemo(() => {
    const syntax = language.includes("json")
      ? json()
      : language.includes("html")
        ? html()
        : language.includes("xml")
          ? xml()
          : language.includes("javascript")
            ? javascript()
            : null;
    return [
      EditorView.lineWrapping,
      colors,
      EditorView.contentAttributes.of({ "aria-label": label }),
      ...(syntax ? [syntax] : []),
    ];
  }, [language, label]);
  return (
    <CodeMirror
      className="source-editor"
      value={value}
      height="100%"
      editable={!!onChange}
      readOnly={!onChange}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      extensions={extensions}
      onChange={onChange}
      basicSetup={{
        highlightActiveLine: !!onChange,
        highlightActiveLineGutter: !!onChange,
        autocompletion: false,
        searchKeymap: true,
      }}
    />
  );
}
